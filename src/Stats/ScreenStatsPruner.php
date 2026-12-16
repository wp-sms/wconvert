<?php

namespace WConvert\Stats;

use WConvert\Database\Connection;
use WConvert\Retention\LeadPruner;

defined('ABSPATH') || exit;

/**
 * Bounded 90-day retention for per-screen journey dimensions (`screen:*`) in
 * `wconvert_stats`, matching {@see ProductStats::RETENTION_DAYS}.
 *
 * Headline campaign totals (`scope = ''`) and channel totals (`channel:*`) are
 * never pruned. Runs on the existing daily {@see LeadPruner::HOOK} schedule so
 * no extra cron event is added to `wp_options`.
 */
final class ScreenStatsPruner
{
    public const RETENTION_DAYS = 90;

    public const BATCH = 5000;

    public function __construct(
        private readonly Connection $db,
    ) {
    }

    public static function retainedFrom(string $today): string
    {
        return StatRange::lastDays(self::RETENTION_DAYS, $today)->from;
    }

    /**
     * Remove one batch of expired `screen:*` counter rows.
     *
     * @return int Rows removed.
     */
    public function prune(?string $today = null): int
    {
        $cutoff = self::retainedFrom($today ?? StatDay::today());
        $removed = $this->db->delete(
            Connection::TABLE_STATS,
            'DELETE FROM %i WHERE scope LIKE %s AND stat_date < %s LIMIT 5000',
            'screen:%',
            $cutoff
        );

        if ($removed >= self::BATCH) {
            $now = time();
            $next = wp_next_scheduled(LeadPruner::HOOK);
            if ($next === false || $next > $now + 300) {
                wp_schedule_single_event($now + 300, LeadPruner::HOOK);
            }
        }

        return $removed;
    }
}
