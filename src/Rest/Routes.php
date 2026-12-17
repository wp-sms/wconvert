<?php

namespace WConvert\Rest;

defined('ABSPATH') || exit;

// Silenced for one compile-time notice on PHP 8.6; see RouteNamespace.php.
// phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
@require_once __DIR__ . '/RouteNamespace.php';

/**
 * Shared REST namespace and explicit permissions for each surface.
 *
 * These are here rather than on whichever controller happened to be written
 * first. A second controller reaching for `OptinController::NAMESPACE` reads
 * as though Optins own the namespace, and the day a third route wants a
 * different capability the answer should be a change to this file rather than
 * a divergence nobody notices.
 *
 * @since 0.1.0
 */
final class Routes implements RouteNamespace
{
    /**
     * Site administration capability (Settings, Connections, Privacy, License).
     */
    public const ADMIN_CAPABILITY = 'manage_options';

    /**
     * Default capability for campaign management.
     *
     * Named rather than written out at each `current_user_can()`, because the
     * eligibility inspector and draft preview share this gate outside REST.
     */
    public const MANAGE_CAPABILITY = 'manage_options';

    /**
     * Non-autoloaded opt-in flag allowing WooCommerce Shop Managers (`manage_woocommerce`)
     * to manage Campaigns, Analytics, and Leads while keeping Settings, Connections,
     * Privacy/Erasure, and Pro License restricted to Administrators.
     */
    public const SHOP_MANAGER_ACCESS_OPTION = 'wconvert_shop_manager_access';

    /**
     * Site-wide configuration: Settings, Connections/Destinations writes,
     * Privacy/Retention/Erasure, Spam Protection, Email Reports, and License.
     */
    public static function canAdminister(): bool
    {
        return current_user_can(self::ADMIN_CAPABILITY);
    }

    /**
     * Whether Administrators have opted in to WooCommerce Shop Manager marketing access.
     */
    public static function shopManagerAccessEnabled(): bool
    {
        return function_exists('get_option') && get_option(self::SHOP_MANAGER_ACCESS_OPTION, '0') === '1';
    }

    public static function setShopManagerAccess(bool $enabled): void
    {
        if (!function_exists('update_option')) {
            return;
        }
        update_option(self::SHOP_MANAGER_ACCESS_OPTION, $enabled ? '1' : '0', false);
    }

    /**
     * Capability string for WordPress admin menu registration.
     *
     * Administrators always keep `manage_options` even if WooCommerce is later
     * deactivated; Shop Managers get `manage_woocommerce` when opted in; and
     * sites can override campaign access via the `wconvert_manage_capability` filter.
     */
    public static function manageCapability(): string
    {
        if (self::canAdminister()) {
            return self::ADMIN_CAPABILITY;
        }

        $filtered = function_exists('apply_filters')
            ? apply_filters('wconvert_manage_capability', self::MANAGE_CAPABILITY)
            : self::MANAGE_CAPABILITY;
        if (is_string($filtered) && $filtered !== '' && $filtered !== self::ADMIN_CAPABILITY && current_user_can($filtered)) {
            return $filtered;
        }

        if (self::shopManagerAccessEnabled() && current_user_can('manage_woocommerce')) {
            return 'manage_woocommerce';
        }

        return is_string($filtered) && $filtered !== '' ? $filtered : self::MANAGE_CAPABILITY;
    }

    /**
     * Campaign management (Campaigns, Analytics, Leads, Help, Preview, Inspector).
     * Capture and beacons are public by nature.
     */
    public static function canManage(): bool
    {
        if (self::canAdminister()) {
            return true;
        }

        $filtered = function_exists('apply_filters')
            ? apply_filters('wconvert_manage_capability', self::MANAGE_CAPABILITY)
            : self::MANAGE_CAPABILITY;
        if (is_string($filtered) && $filtered !== '' && $filtered !== self::ADMIN_CAPABILITY && current_user_can($filtered)) {
            return true;
        }

        return self::shopManagerAccessEnabled() && current_user_can('manage_woocommerce');
    }

    /**
     * The block editor's campaign pickers, and the one read below
     * {@see self::canManage()}.
     *
     * Whoever can open the post editor can place a block, so gating the
     * picker's Refresh on the administration capability would give an Author
     * a block whose list can never be refreshed and nothing that says why.
     * What this answers is narrow on purpose — names, a status and, only for
     * a manager, links into WConvert — never campaign management data.
     */
    public static function canPlaceCampaign(): bool
    {
        return current_user_can('edit_posts') || current_user_can('edit_pages');
    }

    /**
     * The specific REST route WordPress is dispatching, or null for index
     * discovery (`/`), batch requests (`/batch/*`), and direct PHP/test calls.
     */
    public static function requestedRestRoute(): ?string
    {
        $wp = $GLOBALS['wp'] ?? null;
        $route = is_object($wp) && isset($wp->query_vars) && is_array($wp->query_vars)
            ? ($wp->query_vars['rest_route'] ?? null)
            : null;
        if (!is_string($route) || $route === '') {
            return null;
        }
        $normalized = '/' . ltrim($route, '/');
        if ($normalized === '/' || str_starts_with($normalized, '/batch/')) {
            return null;
        }
        return $normalized;
    }

    /**
     * Whether a controller for `$routePrefix` (or the whole WConvert namespace
     * when null) needs to be constructed on this `rest_api_init` request.
     *
     * WordPress Abilities (`/wp-abilities/*`) and MCP endpoints (`/wconvert/mcp`,
     * `/mcp/*`) invoke WConvert's REST controllers internally via `InternalRest`,
     * so routes that abilities reach pass `$includeAgentRoutes = true` (ADR 0154).
     */
    public static function matchesRestRequest(?string $routePrefix = null, bool $includeAgentRoutes = true): bool
    {
        $route = self::requestedRestRoute();
        if ($route === null) {
            return true;
        }
        if ($includeAgentRoutes && self::isAgentRestRoute($route)) {
            return true;
        }
        $namespace = '/' . self::NAMESPACE;
        if ($route === $namespace || $route === $namespace . '/') {
            return true;
        }
        if ($routePrefix === null) {
            return str_starts_with($route, $namespace . '/');
        }
        $target = $namespace . $routePrefix;
        return $route === $target || str_starts_with($route, $target . '/');
    }

    private static function isAgentRestRoute(string $route): bool
    {
        return str_starts_with($route, '/wp-abilities/')
            || $route === '/wconvert/mcp'
            || str_starts_with($route, '/wconvert/mcp/')
            || str_starts_with($route, '/mcp/');
    }

    /*
     * WHY THREE ROUTES ARE PUBLIC (`'__return_true'`).
     *
     * The capture endpoint (and the verification page that guards it) is
     * public **by nature**.
     *
     * The visitor filling in a popup is not logged in and has no capability to
     * check. A nonce is no substitute either: the payload is baked into HTML
     * the full-page cache serves byte-identically to everyone, so a nonce in
     * it is the same nonce for every visitor for the cache's lifetime and
     * authenticates nothing (ADR 0004).
     *
     * So the route is public, deliberately and permanently, and the protection
     * lives where it can actually hold — in
     * {@see \WConvert\Rest\CaptureController} re-reading everything about the
     * form from the server's own published copy, and trusting the client for
     * nothing but the values a person typed.
     *
     * The analytics beacon is public for the same reason and one more.
     *
     * The same reason: it fires from a page the full-page cache serves
     * byte-identically to every visitor, so a nonce in it is the same nonce for
     * everyone for the cache's lifetime and authenticates nothing (ADR 0004).
     *
     * The one more: **the beacon is stateless**, so there is nothing here to
     * authenticate. It carries no visitor id, no device id and no hashed
     * fingerprint, because WConvert mints none (ADR 0017) — what arrives is an
     * Optin id that is already public and one of three words.
     *
     * What that leaves is hardening rather than authentication, and it is
     * light and deliberate: the id is validated against the published set, the
     * IP is hashed into a short-lived transient as a rate limit, and prefetch,
     * prerender and bot traffic is dropped. It stops there, because what abuse
     * costs is a wrong number on one merchant's dashboard rather than data loss
     * or a breach (ADR 0019).
     *
     * Each of the three registers `'__return_true'` itself, so the route says
     * it is public where it is declared.
     */
}
