<?php

namespace WConvert\Admin;

use WConvert\Support\Docs;
use WConvert\Support\ProPresence;
use WConvert\Support\TierManifest;
use WConvert\Support\WpProPresence;

defined('ABSPATH') || exit;

/**
 * Docs and Support under a WConvert row on the Plugins screen (ADR 0145),
 * where WordPress puts "View details": the first place someone looks when the
 * plugin is installed and they do not yet know where to start.
 *
 * On Free installs whose current user can install plugins and has Pro hints on,
 * also adds one quiet action link to the in-app `#pro` showcase page (ADR 0194).
 *
 * Plain links to wconvert.io in a new tab. Pro adds Docs and Support to its own
 * row with its own basename.
 *
 * @since 1.0.0
 */
final class PluginRowMeta
{
    /** @param string $product The plugin whose row this is, for the links' tags (ADR 0189). */
    public function __construct(
        private readonly string $basename,
        private readonly string $product = Docs::FREE,
        private readonly ?ProPresence $pro = null,
    ) {
    }

    public function hooks(): void
    {
        add_filter('plugin_row_meta', [$this, 'links'], 10, 2);

        if ($this->product === Docs::FREE) {
            add_filter('plugin_action_links_' . $this->basename, [$this, 'actionLinks']);
        }
    }

    /**
     * One quiet link to the in-app Pro showcase on Free installs (ADR 0194).
     * Omitted when Pro is already active, installed inactive (its own Activate
     * link sits right beside this row), or hints are turned off.
     *
     * @param mixed $links
     * @param array<string, mixed>|null $installedPlugins
     * @return array<int|string, mixed>
     */
    public function actionLinks($links, ?array $installedPlugins = null): array
    {
        $links = is_array($links) ? $links : [];
        $pro = $this->pro ?? new WpProPresence();

        if ($this->product !== Docs::FREE || !ProHints::shown($pro) || ProHints::proInstalledInactive($pro, $installedPlugins)) {
            return $links;
        }

        $tiers = TierManifest::load()->forTheAdmin();
        $product = $tiers['pro']['product_name'] ?? 'WConvert Pro';

        return $links + [
            'wconvert-pro' => sprintf(
                '<a href="%1$s">%2$s</a>',
                esc_url(admin_url(AdminMenu::PRO_HREF)),
                esc_html(sprintf(/* translators: %s: the paid product's name, e.g. “WConvert Pro”. */ __('Explore %s', 'wconvert'), $product))
            ),
        ];
    }

    /**
     * @param mixed $meta
     * @param mixed $file
     * @return array<int|string, mixed>
     */
    public function links($meta, $file): array
    {
        $meta = is_array($meta) ? $meta : [];

        if ($file !== $this->basename) {
            return $meta;
        }

        $link = static fn (string $url, string $label): string => sprintf(
            '<a href="%1$s" target="_blank" rel="noreferrer">%2$s<span class="screen-reader-text"> %3$s</span></a>',
            esc_url($url),
            esc_html($label),
            esc_html__('(opens in a new tab)', 'wconvert')
        );

        return $meta + [
            'wconvert-docs' => $link(Docs::url('', '', 'plugins-screen', $this->product), __('Docs', 'wconvert')),
            'wconvert-support' => $link(Docs::tagged(Docs::SUPPORT, 'plugins-screen', $this->product), __('Support', 'wconvert')),
        ];
    }
}
