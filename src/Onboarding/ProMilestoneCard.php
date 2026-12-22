<?php

namespace WConvert\Onboarding;

use WConvert\Admin\ProHints;
use WConvert\Support\ProPresence;

defined('ABSPATH') || exit;

/**
 * Dismissible milestone card on the Campaigns screen for active Free sites
 * (ADR 0194).
 *
 * Shows only when every condition holds:
 *  - Free install, user can `install_plugins`, and `wconvert_show_pro_hints` is on;
 *  - Pro is not already installed inactive (header/menu already point to Plugins);
 *  - the getting-started checklist is hidden AND the review card is not showing
 *    (strictly one card at a time above Campaigns);
 *  - this user has not dismissed the card;
 *  - the site has reached at least {@see self::THRESHOLD} lifetime conversions.
 *
 * **Per user, in user meta**, like {@see ChecklistDismissal} and {@see ReviewAsk}.
 * Dismissal is permanent. No database tables or columns are added; the count scan
 * is cached for one hour in a finite-TTL (non-autoloaded) transient.
 */
final class ProMilestoneCard
{
    /** Suffixed with the blog id: one user spans every site of a network. */
    public const META = 'wconvert_pro_card_dismissed_';

    /** Cached lifetime conversion total, 1 hour TTL (autoload = 'no'). */
    public const CACHE = 'wconvert_pro_milestone_count';

    /** Minimum lifetime conversions before the milestone card appears. */
    public const THRESHOLD = 10;

    /**
     * @param callable(): int $totalConversions
     * @param array<string, mixed>|null $installedPlugins
     * @return array{conversions: int}|null
     */
    public function state(
        int $userId,
        ProPresence $pro,
        callable $totalConversions,
        bool $checklistHidden,
        ?string $reviewAsk,
        ?array $installedPlugins = null,
    ): ?array {
        if (
            $userId <= 0
            || !$checklistHidden
            || $reviewAsk !== null
            || !ProHints::shown($pro)
            || ProHints::proInstalledInactive($pro, $installedPlugins)
            || $this->dismissed($userId)
        ) {
            return null;
        }

        $count = $totalConversions();

        return $count >= self::THRESHOLD ? ['conversions' => $count] : null;
    }

    public function dismissed(int $userId): bool
    {
        return $userId > 0 && (bool) get_user_meta($userId, self::key(), true);
    }

    public function dismiss(int $userId): void
    {
        if ($userId > 0) {
            update_user_meta($userId, self::key(), 1);
        }
    }

    /**
     * Lifetime conversions, scanning `wconvert_stats` at most once an hour.
     *
     * @phpstan-impure
     *
     * @param callable(): int $scan
     */
    public static function cachedTotalConversions(callable $scan): int
    {
        $cached = get_transient(self::CACHE);

        if (is_int($cached) || (is_string($cached) && ctype_digit($cached))) {
            return (int) $cached;
        }

        $total = max(0, $scan());
        set_transient(self::CACHE, (string) $total, HOUR_IN_SECONDS);

        return $total;
    }

    public static function key(): string
    {
        return self::META . get_current_blog_id();
    }
}
