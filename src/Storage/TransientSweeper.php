<?php

namespace WConvert\Storage;

use WConvert\Database\Connection;
use WConvert\Destination\SubmissionDispatcher;

defined('ABSPATH') || exit;

/**
 * Sweeps expired WConvert transients from `wp_options` on sites without a
 * persistent external object cache.
 *
 * WordPress core does not run a scheduled job to delete expired transients,
 * so per-visitor rate-limit keys (`wconvert_beacon_*`, `wconvert_capture_*`)
 * would otherwise accumulate indefinitely in `wp_options`. Runs on the shared
 * {@see SubmissionDispatcher::RECOVER} schedule rather than adding another
 * event to the `cron` option.
 */
final class TransientSweeper
{
    public const BATCH = 500;

    private const PASSES = 4;

    private const CATCHUP_SECONDS = 300;

    private const TIMEOUT_PREFIX = '_transient_timeout_wconvert_';

    private const VALUE_PREFIX = '_transient_';

    public function __construct(
        private readonly Connection $db,
    ) {
    }

    /**
     * Remove expired WConvert transient pairs from `wp_options`.
     *
     * @return int Number of expired transient pairs removed.
     */
    public function prune(?int $now = null): int
    {
        if (function_exists('wp_using_ext_object_cache') && wp_using_ext_object_cache()) {
            return 0;
        }

        $now ??= time();
        $removed = 0;
        $hasMore = false;

        for ($pass = 0; $pass < self::PASSES; $pass++) {
            $rows = $this->db->results(
                Connection::TABLE_OPTIONS,
                'SELECT option_name FROM %i WHERE option_name LIKE %s AND CAST(option_value AS UNSIGNED) > 0 AND CAST(option_value AS UNSIGNED) <= %d ORDER BY option_id ASC LIMIT 500',
                '\_transient\_timeout\_wconvert\_%',
                $now
            );

            $passRemoved = 0;

            foreach ($rows as $row) {
                $timeout = (string) ($row['option_name'] ?? '');
                if (!str_starts_with($timeout, self::TIMEOUT_PREFIX)) {
                    continue;
                }

                // Re-check expiry in the DELETE so a transient renewed between
                // SELECT and DELETE is never removed.
                $deleted = $this->db->delete(
                    Connection::TABLE_OPTIONS,
                    'DELETE FROM %i WHERE option_name = %s AND CAST(option_value AS UNSIGNED) > 0 AND CAST(option_value AS UNSIGNED) <= %d',
                    $timeout,
                    $now
                );

                if ($deleted <= 0) {
                    continue;
                }

                $value = self::VALUE_PREFIX . substr($timeout, strlen('_transient_timeout_'));
                $this->db->delete(Connection::TABLE_OPTIONS, 'DELETE FROM %i WHERE option_name = %s', $value);
                wp_cache_delete($timeout, 'options');
                wp_cache_delete($value, 'options');
                $passRemoved++;
            }

            $removed += $passRemoved;

            if (count($rows) < self::BATCH || $passRemoved === 0) {
                $hasMore = false;
                break;
            }

            $hasMore = true;
        }

        if ($hasMore) {
            self::scheduleCatchup($now);
        }

        return $removed;
    }

    private static function scheduleCatchup(int $now): void
    {
        $next = wp_next_scheduled(SubmissionDispatcher::RECOVER);
        if ($next === false || $next > $now + self::CATCHUP_SECONDS) {
            wp_schedule_single_event($now + self::CATCHUP_SECONDS, SubmissionDispatcher::RECOVER);
        }
    }
}
