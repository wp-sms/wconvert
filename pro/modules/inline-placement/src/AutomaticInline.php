<?php

namespace WConvert\Pro\Module\InlinePlacement;

use WConvert\Frontend\Payload;
use WConvert\Frontend\RequestContextFactory;
use WConvert\Optin\InlinePlacement;
use WConvert\Optin\PublishedOptin;
use WConvert\Optin\PublishedSet;
use WConvert\Rules\Degradation;
use WConvert\Support\Ulid;
use WConvert\Targeting\RoleRegistry;

defined('ABSPATH') || exit;

/** Outputs candidates only. Visitor eligibility and the winner remain client-side. */
final class AutomaticInline
{
    private bool $inserted = false;

    /** @var list<array<string, mixed>>|null */
    private ?array $entries = null;

    public function __construct(
        private readonly PublishedSet $published,
        private readonly Degradation $degradation,
        private readonly RoleRegistry $roles,
    ) {
    }

    public function hooks(): void
    {
        add_action('wconvert_frontend_entries', function (array $entries): void {
            $this->entries = array_values($entries);
        });
        add_action('woocommerce_after_single_product_summary', [$this, 'product'], 5);
        add_filter('render_block_woocommerce/add-to-cart-form', [$this, 'productBlock'], 20, 3);
        add_filter('render_block_woocommerce/add-to-cart-with-options', [$this, 'productBlock'], 20, 3);
        add_filter('the_content', [$this, 'content'], 20);
        add_filter('render_block_core/post-content', [$this, 'block'], 20, 3);
    }

    public function content(string $html): string
    {
        // Block themes have an explicit Post Content boundary below; nested
        // Query Loops must never consume the main article's placement.
        if (wp_is_block_theme() || !in_the_loop() || !is_main_query()
            || count(array_keys($GLOBALS['wp_current_filter'] ?? [], 'the_content', true)) > 1) {
            return $html;
        }
        return $this->place($html, (int) get_the_ID());
    }

    /** @param array<string, mixed> $parsed */
    public function block(string $html, array $parsed, \WP_Block $block): string
    {
        if (!wp_is_block_theme() || isset($block->context['queryId'])) {
            return $html;
        }
        // core/post-content owns exactly one wrapper. Keep that wrapper and
        // all its attributes verbatim, and insert inside it, never beside it.
        if (!preg_match('~\A(<(div|main|section|article)\b[^>]*>)(.*)(</\2>)\z~s', $html, $parts)) {
            return $html;
        }
        return $parts[1] . $this->place($parts[3], (int) ($block->context['postId'] ?? 0)) . $parts[4];
    }

    /** Classic WooCommerce hook (also fired by block themes using the legacy product template). */
    public function product(): void
    {
        $id = (int) get_queried_object_id();
        if (!$this->canInsertOnProduct($id, (int) get_the_ID())) return;
        $entries = $this->resolvedEntries();
        if ($entries === []) return;
        $html = self::insertCandidates('', $entries, 'product');
        $this->inserted = $html !== '';
        // Only escaped, hidden campaign markers are emitted; no merchant HTML.
        echo $html;
    }

    /** Blockified WooCommerce single-product template boundary (never fires inside related/query loops).
     * @param array<string, mixed> $parsed */
    public function productBlock(string $html, array $parsed, \WP_Block $block): string
    {
        if (!wp_is_block_theme() || isset($block->context['queryId'])) {
            return $html;
        }
        $id = (int) get_queried_object_id();
        $postId = (int) ($block->context['postId'] ?? get_the_ID());
        if (!$this->canInsertOnProduct($id, $postId)) {
            return $html;
        }
        $entries = $this->resolvedEntries();
        if ($entries === []) {
            return $html;
        }
        $markers = self::insertCandidates('', $entries, 'product');
        if ($markers === '') {
            return $html;
        }
        $this->inserted = true;
        return $html . $markers;
    }

    private function canInsertOnProduct(int $queriedId, int $postId): bool
    {
        return !$this->inserted && $queriedId > 0 && $postId === $queriedId
            && !is_admin() && !is_feed() && !is_preview()
            && !(defined('REST_REQUEST') && REST_REQUEST)
            && is_singular('product')
            && !post_password_required($queriedId)
            && get_post_meta($queriedId, '_elementor_edit_mode', true) !== 'builder'
            && get_post_meta($queriedId, '_et_pb_use_builder', true) !== 'on';
    }

    private function place(string $html, int $postId): string
    {
        if ($this->inserted || trim($html) === '' || is_admin() || is_feed() || is_preview()
            || (defined('REST_REQUEST') && REST_REQUEST) || doing_filter('get_the_excerpt')
            || !is_singular(['post', 'page']) || $postId !== get_queried_object_id()
            || post_password_required($postId)
            || get_post_meta($postId, '_elementor_edit_mode', true) === 'builder'
            || get_post_meta($postId, '_et_pb_use_builder', true) === 'on') {
            return $html;
        }
        $entries = $this->resolvedEntries();
        if ($entries === []) {
            return $html;
        }
        $result = self::insertCandidates($html, $entries);
        $this->inserted = $result !== $html;
        return $result;
    }

    /** @return list<array<string, mixed>> */
    private function resolvedEntries(): array
    {
        if ($this->entries !== null) {
            return $this->entries;
        }
        $raw = $this->published->all();
        if ($raw === []) {
            return $this->entries = [];
        }
        $set = PublishedOptin::fromSet($raw);
        return $this->entries = $set === [] ? [] : Payload::forRequest($set, RequestContextFactory::forPublishedSet($set, $this->roles), $this->degradation);
    }

    /** @param list<array<string, mixed>> $entries */
    public static function insertCandidates(string $html, array $entries, string $surface = 'content'): string
    {
        $seen = [];
        // Derive all boundaries from the original article, not from anchors
        // already inserted by another candidate. Offsets remain byte-stable.
        $insertions = [];
        foreach ($entries as $entry) {
            $id = $entry['anchor'] ?? $entry['id'] ?? '';
            $placement = InlinePlacement::normalize($entry['inline_placement'] ?? null);
            if (($entry['display_type'] ?? '') !== 'inline' || $placement === null
                || !is_string($id) || !Ulid::isOne($id)) {
                continue;
            }
            if (($placement['position'] === 'after_product_summary') !== ($surface === 'product')) continue;
            // Each A/B arm has a candidate at its configured position. Only
            // the assigned arm may promote its candidate to the family anchor.
            $candidateId = (string) ($entry['id'] ?? '');
            if (!Ulid::isOne($candidateId) || isset($seen[$candidateId])) {
                continue;
            }
            $seen[$candidateId] = true;
            $marker = '<div hidden data-wconvert-auto="' . esc_attr($candidateId) . '" data-wconvert-owner="' . esc_attr($id) . '"></div>';
            if (str_contains($html, $marker)) {
                continue;
            }
            $placed = $surface === 'product' ? $html . $marker : ContentInsertion::insert($html, $marker, $placement);
            $at = strpos($placed, $marker);
            if ($at !== false) {
                $insertions[$at] = ($insertions[$at] ?? '') . $marker;
            }
        }
        krsort($insertions, SORT_NUMERIC);
        foreach ($insertions as $offset => $markers) {
            $html = substr($html, 0, $offset) . $markers . substr($html, $offset);
        }
        return $html;
    }
}
