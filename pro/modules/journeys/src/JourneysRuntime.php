<?php

namespace WConvert\Pro\Module\Journeys;

use WConvert\Assets\BuiltAsset;
use WConvert\Frontend\LoaderEnqueue;

defined('ABSPATH') || exit;

/**
 * Enqueues Pro's question/branching/result journey runtime only on pages that
 * actually carry a Pro journey campaign, keeping ordinary Pro pages lighter.
 */
final class JourneysRuntime
{
    private const HANDLE = 'wconvert-journeys';
    private const DIST = 'modules/journeys/public/journeys.js';

    private bool $needed = false;

    public function hooks(): void
    {
        add_action('wconvert_frontend_runtime_entries', function (array $entries): void {
            foreach ($entries as $entry) {
                if (is_array($entry) && self::needed($entry)) {
                    $this->needed = true;
                    return;
                }
            }
        });
        add_action('wp_enqueue_scripts', [$this, 'enqueue'], LoaderEnqueue::PRIORITY + 5);
        add_filter('wconvert_pro_loader_dependencies', static function (array $deps): array {
            if (wp_script_is(self::HANDLE, 'enqueued')) {
                $deps[] = self::HANDLE;
            }
            return $deps;
        });
    }

    public function enqueue(): void
    {
        if (!$this->needed || is_admin() || is_feed() || is_robots() || is_embed()) {
            return;
        }
        $path = WCONVERT_PRO_DIR . self::DIST;
        if (!is_file($path)) {
            return;
        }
        wp_enqueue_script(
            self::HANDLE,
            WCONVERT_PRO_URL . self::DIST,
            [],
            BuiltAsset::version($path),
            ['in_footer' => true, 'strategy' => 'defer']
        );
    }

    /** @param array<string, mixed> $entry */
    public static function needed(array $entry): bool
    {
        $tree = $entry['template']['tree'] ?? null;
        if (!is_array($tree)) {
            return false;
        }
        if (isset($tree['graph']) && is_array($tree['graph'])) {
            return true;
        }
        foreach ($tree['steps'] ?? [] as $step) {
            if (!is_array($step)) {
                continue;
            }
            if (($step['kind'] ?? null) === 'result') {
                return true;
            }
            if (isset($step['content']) && is_array($step['content']) && self::hasQuestion($step['content'])) {
                return true;
            }
        }
        return false;
    }

    /** @param array<string, mixed> $node */
    private static function hasQuestion(array $node): bool
    {
        if (($node['type'] ?? null) === 'question') {
            return true;
        }
        foreach (['children', 'start', 'end'] as $branch) {
            if (!isset($node[$branch]) || !is_array($node[$branch])) {
                continue;
            }
            foreach ($node[$branch] as $child) {
                if (is_array($child) && self::hasQuestion($child)) {
                    return true;
                }
            }
        }
        return false;
    }
}
