<?php

namespace WConvert\Lead;

use WConvert\Database\Connection;
use WConvert\Stats\StatDay;
use WConvert\Stats\StatKind;
use WConvert\Stats\StatsRepository;
use WConvert\Support\Ulid;

defined('ABSPATH') || exit;

/** Serializes each journey's accepted requests before handing work to the queue. */
final class JourneyCapture
{
    public const ACCEPTED = 'wconvert_submission_accepted';

    public function __construct(private readonly Connection $db, private readonly StatsRepository $stats,
        private readonly ?\WConvert\Destination\DestinationStore $destinations = null) {}

    /** @param array{receipt: string, expires: int} $grant
     * @param array<string, mixed> $tree
     * @param array{purpose: string, destination_ids: list<string>} $setting
     * @return array{id: string, submission: string, first: bool, replay: bool, reward?: array<string, list<array<string, mixed>|null>>}
     */
    public function accept(string $optinId, string $contract, array $grant, array $tree, string $submissionId, Submission $submitted, array $setting): array
    {
        /** @var array{id: string, submission: string, first: bool, replay: bool} $result */
        $result = $this->db->transaction(function () use ($optinId, $contract, $grant, $tree, $submissionId, $submitted, $setting): array {
            $key = $grant['receipt'];
            $this->db->upsert(Connection::TABLE_OPTIONS,
                'INSERT INTO %i (option_name, option_value, autoload) VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE option_name = VALUES(option_name)',
                $key, (string) wp_json_encode(['expires' => $grant['expires'], 'lead' => null]), 'off');
            $row = $this->db->row(Connection::TABLE_OPTIONS, 'SELECT option_value FROM %i WHERE option_name = %s FOR UPDATE', $key);
            $receipt = json_decode((string) ($row['option_value'] ?? ''), true);
            if (!is_array($receipt) || ($receipt['revoked'] ?? false) || ($receipt['expires'] ?? 0) <= time()) { throw new CaptureConflict('expired'); }
            $leadId = $receipt['lead'] ?? null;
            $stored = is_string($leadId) ? $this->db->row(Connection::TABLE_LEADS,
                'SELECT id, optin_id, email, phone, fields, created_at FROM %i WHERE id = %s FOR UPDATE', $leadId) : null;
            if ($leadId !== null && $stored === null) { throw new CaptureConflict('erased'); }
            $data = $stored === null ? ['capture' => ['contract' => $contract, 'receipt_key' => $key, 'expires' => $grant['expires'], 'submissions' => []]]
                : json_decode((string) $stored['fields'], true);
            if (!is_array($data) || ($data['capture']['contract'] ?? null) !== $contract) { throw new CaptureConflict('changed'); }
            $values = array_filter(['email' => $submitted->email, 'phone' => $submitted->phone, ...$submitted->fields], static fn ($value): bool => $value !== null);
            ksort($values);
            $hash = hash('sha256', (string) wp_json_encode([$values, $submitted->questionAnswers]));
            $accepted = $data['capture']['submissions'];
            $primary = ($tree['submissions'][0]['id'] ?? '') === $submissionId;
            if (isset($accepted[$submissionId])) {
                if (!hash_equals($accepted[$submissionId]['request_hash'], $hash)) { throw new CaptureConflict('fixed'); }
                return ['id' => (string) $leadId, 'submission' => $submissionId, 'first' => $primary, 'replay' => true];
            }
            if (($stored === null && !$primary) || ($stored !== null && $primary) || count($accepted) >= 2) { throw new CaptureConflict('order'); }
            $currentQuestions = [];
            foreach ($submitted->questionAnswers as $answer) {
                $currentQuestions[$answer['id']] = $answer['values'];
            }
            foreach ($accepted as $acceptedId => $snapshot) {
                if (array_intersect(array_keys($snapshot['values']), array_diff(array_keys($values), ['consent_text'])) !== []) { throw new CaptureConflict('fixed'); }
                $priorQuestions = [];
                foreach ($snapshot['question_answers'] ?? [] as $answer) {
                    $priorQuestions[$answer['id']] = $answer['values'];
                }
                $covered = $snapshot['question_ids'] ?? QuestionCapture::coveredIds($tree, $snapshot['question_answers'] ?? [],
                    (string) ($snapshot['submission_id'] ?? $acceptedId));
                foreach ($covered as $id) {
                    if (($priorQuestions[$id] ?? null) !== ($currentQuestions[$id] ?? null)) { throw new CaptureConflict('fixed'); }
                }
            }
            $now = gmdate('Y-m-d\TH:i:s\Z');
            $routes = [];
            foreach ($setting['destination_ids'] as $destinationId) {
                $destination = $this->destinations?->find($destinationId);
                if ($destination !== null) $routes[$destinationId] = \WConvert\Destination\RouteIdentity::of($destination);
            }
            $consents = $tree['submissions'][array_search($submissionId, array_column($tree['submissions'], 'id'), true)]['consents'];
            $coveredIds = QuestionCapture::coveredIds($tree, $submitted->questionAnswers, $submissionId);
            $fieldMappings = is_array($setting['field_mappings'] ?? null) ? $setting['field_mappings'] : [];
            // Compact canonical snapshot: omit redundant top-level copies (`answers`,
            // `question_answers`) and empty optional arrays; Lead::fromRow() derives
            // them cleanly on read while keeping legacy rows readable.
            $snapshot = [
                'accepted_at' => $now,
                'request_hash' => $hash,
                'purpose' => $setting['purpose'],
                'values' => $values,
                'handoff' => $setting['destination_ids'] === [] ? 'complete' : 'pending',
            ];
            if ($consents !== []) $snapshot['consent_ids'] = $consents;
            if ($coveredIds !== [] || $submitted->questionAnswers !== []) {
                $snapshot['question_answers'] = $submitted->questionAnswers;
                $snapshot['question_ids'] = $coveredIds;
            }
            if ($setting['destination_ids'] !== []) $snapshot['destination_ids'] = $setting['destination_ids'];
            if ($fieldMappings !== []) $snapshot['field_mappings'] = $fieldMappings;
            if ($routes !== []) $snapshot['route_identities'] = $routes;
            $data['capture']['submissions'][$submissionId] = $snapshot;
            // The page the Lead started on. A later step of the journey does not move it.
            if ($stored === null && $submitted->source !== null) $data['capture']['source'] = $submitted->source;
            $email = $stored['email'] ?? $submitted->email;
            $phone = $stored['phone'] ?? $submitted->phone;
            if ($stored === null) {
                $leadId = Ulid::generate();
                $this->db->insert(Connection::TABLE_LEADS, [
                    'id' => $leadId, 'optin_id' => $optinId, 'email' => $email, 'phone' => $phone,
                    'fields' => (string) wp_json_encode($data), 'created_at' => current_time('mysql'),
                ]);
                $this->db->update(Connection::TABLE_OPTIONS, ['option_value' => (string) wp_json_encode(['expires' => $grant['expires'], 'lead' => $leadId])], ['option_name' => $key]);
                $resultAt = array_search('result', array_column($tree['steps'] ?? [], 'kind'), true);
                if ($resultAt === false) {
                    $this->stats->increment($optinId, StatKind::Conversion, StatDay::today());
                }
            } else {
                $this->db->update(Connection::TABLE_LEADS, ['email' => $email, 'phone' => $phone, 'fields' => (string) wp_json_encode($data)], ['id' => $leadId]);
            }
            $this->stats->increment($optinId, StatKind::Capture, StatDay::today());
            if ($setting['purpose'] !== 'request') { $this->stats->increment($optinId, StatKind::Conversion, StatDay::today(), 'channel:' . $setting['purpose']); }
            return ['id' => $leadId, 'submission' => $submissionId, 'first' => $primary, 'replay' => false];
        });
        wp_cache_delete($grant['receipt'], 'options');
        // A queue outage cannot undo an accepted capture. The pending snapshot is recoverable.
        if (!$result['replay']) {
            // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.DynamicHooknameFound -- self::ACCEPTED is 'wconvert_'-prefixed.
            try { do_action(self::ACCEPTED, $result['id'], $submissionId); }
            catch (\Throwable) {
                if (defined('WP_DEBUG') && WP_DEBUG) {
                    // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- under WP_DEBUG only; the recovery sweep hands the submission over later.
                    error_log('WConvert: accepted submission is awaiting queue handoff.');
                }
            }
        }
        return self::withReward($result, $tree);
    }

    /**
     * The primary submission's reply, and its replay, carry the codes and
     * resource links the page held back (ADR 0164). Read from the published
     * tree on every request, so nothing is stored.
     *
     * @param array{id: string, submission: string, first: bool, replay: bool} $result
     * @param array<string, mixed> $tree
     * @return array{id: string, submission: string, first: bool, replay: bool, reward?: array<string, list<array<string, mixed>|null>>}
     */
    private static function withReward(array $result, array $tree): array
    {
        $reward = $result['first'] ? \WConvert\Template\HeldReward::of($tree) : [];

        return $reward === [] ? $result : $result + ['reward' => $reward];
    }
}
