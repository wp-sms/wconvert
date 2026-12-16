<?php

namespace WConvert\Queue;

use WConvert\Destination\PushJob;

defined('ABSPATH') || exit;

/** A bounded view of WConvert outcomes in Action Scheduler's own logs. */
final class RecentPushHistory
{
    private const PREFIX = 'wconvert-outcome-v1:';
    private static int $current = 0;

    public static function hooks(): void
    {
        add_action('action_scheduler_before_execute', [self::class, 'begin'], 1, 1);
        add_action('action_scheduler_after_execute', [self::class, 'end'], 99, 0);
        add_action('action_scheduler_failed_execution', [self::class, 'end'], 99, 0);
    }

    public static function begin(int $id): void { self::$current = $id; }
    public static function end(): void { self::$current = 0; }

    public static function record(string $outcome, int $attempt): void
    {
        if (self::$current <= 0 || !class_exists(\ActionScheduler::class)) return;
        if (!in_array($outcome, ['accepted', 'retry_scheduled', 'needs_attention', 'skipped'], true)) return;
        \ActionScheduler::logger()->log(self::$current, self::PREFIX . wp_json_encode(['outcome' => $outcome, 'attempt' => $attempt]));
    }

    /** @return list<array<string, mixed>> */
    public static function recent(string $destinationId, int $limit = 25): array
    {
        if (!class_exists(\ActionScheduler::class)) return [];
        $limit = max(1, min(100, $limit));
        $store = \ActionScheduler::store();

        $batched = self::recentFromDb($store, $destinationId, $limit);
        if ($batched !== null) {
            return $batched;
        }

        // Fallback for non-DB stores or test doubles.
        // AS cannot index nested argument fields. Bound the candidate page.
        $ids = $store->query_actions(['hook' => PushJob::HOOK, 'group' => ActionSchedulerQueue::GROUP,
            'per_page' => 100, 'orderby' => 'date', 'order' => 'DESC']);
        $rows = [];
        foreach ($ids as $id) {
            $action = $store->fetch_action($id);
            $args = $action->get_args();
            $job = PushJob::fromArgs(is_array($args[0] ?? null) ? $args[0] : []);
            if ($job === null || $job->destinationId !== $destinationId) continue;
            $outcome = null;
            $at = null;
            foreach (\ActionScheduler::logger()->get_logs($id) as $entry) {
                $parsed = self::parseOutcome($entry->get_message());
                if ($parsed !== null) {
                    $outcome = $parsed;
                    $at = $entry->get_date()->format('Y-m-d H:i:s');
                }
            }
            $status = $store->get_status($id);
            $rows[] = self::row((int) $id, $job, $status, $outcome, $at);
            if (count($rows) >= $limit) break;
        }
        return $rows;
    }

    /**
     * Two bounded SQL queries (actions + logs for matched IDs) instead of up to
     * 300 individual store/logger queries when Action Scheduler uses its DB store.
     *
     * @return list<array<string, mixed>>|null Null when the DB store is not active.
     */
    private static function recentFromDb(object $store, string $destinationId, int $limit): ?array
    {
        if (!class_exists(\ActionScheduler_DBStore::class) || !$store instanceof \ActionScheduler_DBStore) {
            return null;
        }
        global $wpdb;
        if (!is_object($wpdb) || !method_exists($wpdb, 'get_results') || !method_exists($wpdb, 'prepare')) {
            return null;
        }
        $prefix = is_string($wpdb->prefix ?? null) ? $wpdb->prefix : '';
        if ($prefix === '') {
            return null;
        }

        $actionsTable = $prefix . 'actionscheduler_actions';
        $groupsTable = $prefix . 'actionscheduler_groups';
        $logsTable = $prefix . 'actionscheduler_logs';

        // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery,WordPress.DB.DirectDatabaseQuery.NoCaching -- bounded admin diagnostics read over Action Scheduler tables.
        $candidates = $wpdb->get_results($wpdb->prepare(
            'SELECT a.action_id, a.args, a.extended_args, a.status
             FROM %i a
             INNER JOIN %i g ON g.group_id = a.group_id
             WHERE a.hook = %s AND g.slug = %s
             ORDER BY a.scheduled_date_gmt DESC, a.action_id DESC
             LIMIT 100',
            $actionsTable,
            $groupsTable,
            PushJob::HOOK,
            ActionSchedulerQueue::GROUP
        ), ARRAY_A);

        if (!is_array($candidates) || $candidates === []) {
            return [];
        }

        $matched = [];
        foreach ($candidates as $candidate) {
            if (!is_array($candidate)) continue;
            $rawArgs = is_string($candidate['extended_args'] ?? null) && $candidate['extended_args'] !== ''
                ? $candidate['extended_args']
                : (string) ($candidate['args'] ?? '[]');
            $decoded = json_decode($rawArgs, true);
            $job = PushJob::fromArgs(is_array($decoded[0] ?? null) ? $decoded[0] : []);
            if ($job === null || $job->destinationId !== $destinationId) continue;
            $id = (int) ($candidate['action_id'] ?? 0);
            if ($id <= 0) continue;
            $matched[$id] = ['job' => $job, 'status' => (string) ($candidate['status'] ?? '')];
            if (count($matched) >= $limit) break;
        }

        if ($matched === []) {
            return [];
        }

        $ids = array_keys($matched);
        $placeholders = implode(', ', array_fill(0, count($ids), '%d'));
        $likePrefix = method_exists($wpdb, 'esc_like')
            ? $wpdb->esc_like(self::PREFIX) . '%'
            : self::PREFIX . '%';
        // phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery,WordPress.DB.DirectDatabaseQuery.NoCaching,WordPress.DB.PreparedSQL.InterpolatedNotPrepared,WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare,WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber -- bounded integer IN list built from array_fill('%d').
        $logRows = $wpdb->get_results($wpdb->prepare(
            "SELECT action_id, message, log_date_gmt FROM %i WHERE action_id IN ({$placeholders}) AND message LIKE %s ORDER BY log_id ASC",
            $logsTable,
            ...$ids,
            ...[$likePrefix]
        ), ARRAY_A);
        // phpcs:enable WordPress.DB.DirectDatabaseQuery.DirectQuery,WordPress.DB.DirectDatabaseQuery.NoCaching,WordPress.DB.PreparedSQL.InterpolatedNotPrepared,WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare,WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber

        $outcomes = [];
        foreach (is_array($logRows) ? $logRows : [] as $log) {
            if (!is_array($log)) continue;
            $parsed = self::parseOutcome((string) ($log['message'] ?? ''));
            if ($parsed === null) continue;
            $actionId = (int) ($log['action_id'] ?? 0);
            $outcomes[$actionId] = [
                'outcome' => $parsed,
                'at' => is_string($log['log_date_gmt'] ?? null) && $log['log_date_gmt'] !== '' ? $log['log_date_gmt'] : null,
            ];
        }

        $rows = [];
        foreach ($matched as $id => $entry) {
            $rows[] = self::row(
                $id,
                $entry['job'],
                $entry['status'],
                $outcomes[$id]['outcome'] ?? null,
                $outcomes[$id]['at'] ?? null
            );
        }

        return $rows;
    }

    private static function parseOutcome(string $message): ?string
    {
        if (!str_starts_with($message, self::PREFIX)) {
            return null;
        }
        $decoded = json_decode(substr($message, strlen(self::PREFIX)), true);
        if (!is_array($decoded)) {
            return null;
        }
        $outcome = $decoded['outcome'] ?? null;
        return is_string($outcome) && in_array($outcome, ['accepted', 'retry_scheduled', 'needs_attention', 'skipped'], true)
            ? $outcome
            : null;
    }

    /** @return array<string, mixed> */
    private static function row(int $id, PushJob $job, string $status, ?string $outcome, ?string $at): array
    {
        return [
            'id' => $id,
            'lead' => $job->leadId,
            'submission' => $job->submissionId,
            'attempt' => $job->attempt,
            'at' => $at,
            'status' => $status,
            'outcome' => $outcome ?? ($status === 'pending' ? 'queued' : ($status === 'in-progress' ? 'running' : 'unknown')),
        ];
    }
}
