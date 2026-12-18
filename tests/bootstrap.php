<?php

/**
 * PHPUnit bootstrap.
 *
 * The suite runs standalone: no WordPress, no database. Everything under test
 * here is either a pure function or a class whose WordPress touchpoints are
 * passed in, so a WordPress install would add minutes and prove nothing extra.
 */

require_once dirname(__DIR__) . '/vendor/autoload.php';

// Both plugin trees guard their files with `defined('ABSPATH') || exit`, so
// nothing loads without it.
if (!defined('ABSPATH')) {
    define('ABSPATH', '/');
}

// Pro carries its own PSR-4 autoloader rather than riding on free's Composer
// map — see the header of pro/src/autoload.php for why. Requiring that same
// file here keeps one definition of where Pro's classes live.
require_once dirname(__DIR__) . '/pro/src/autoload.php';

// Plain-text answer fixtures retain newlines; WordPress integration verifies
// the real sanitization boundary rather than this standalone test shim.
if (!function_exists('sanitize_textarea_field')) {
    function sanitize_textarea_field(string $text): string
    {
        return trim(strip_tags($text));
    }
}

/*
 * The handful of WordPress functions the units under test call.
 *
 * Deliberately tiny, and deliberately not a WordPress test install: a class
 * that needs more of WordPress than this is a class whose WordPress
 * touchpoints should have been passed in. Each stub is the real function's
 * documented behaviour for the arguments WConvert actually passes.
 */
if (!function_exists('current_time')) {
    function current_time(string $type, int $gmt = 0): string
    {
        return $type === 'mysql' ? gmdate('Y-m-d H:i:s') : (string) time();
    }
}

if (!function_exists('wp_json_encode')) {
    /** @param mixed $data */
    function wp_json_encode($data, int $options = 0): string|false
    {
        return json_encode($data, $options);
    }
}

if (!function_exists('wp_cache_delete')) {
    function wp_cache_delete(string $key, string $group = ''): void
    {
    }
}

/* Action Scheduler's enqueue boundary, controllable by queue adapter tests. */
$GLOBALS['wconvertTestActionSchedulerId'] = 1;
$GLOBALS['wconvertTestScheduledActions'] = [];

if (!function_exists('as_enqueue_async_action')) {
    /** @param array<mixed> $args */
    function as_enqueue_async_action(string $hook, array $args = [], string $group = '', bool $unique = false, int $priority = 10): int
    {
        $GLOBALS['wconvertTestScheduledActions'][] = compact('hook', 'args', 'group', 'unique', 'priority');

        return (int) $GLOBALS['wconvertTestActionSchedulerId'];
    }
}

if (!function_exists('as_schedule_single_action')) {
    /** @param array<mixed> $args */
    function as_schedule_single_action(int $timestamp, string $hook, array $args = [], string $group = '', bool $unique = false, int $priority = 10): int
    {
        $GLOBALS['wconvertTestScheduledActions'][] = compact('timestamp', 'hook', 'args', 'group', 'unique', 'priority');

        return (int) $GLOBALS['wconvertTestActionSchedulerId'];
    }
}

/*
 * The action hook, and only the action hook.
 *
 * `wconvert_lead_captured` is the seam a [[Destination]] dispatch attaches to
 * (#30), and the ordering guarantee around it — the local row written FIRST and
 * ALWAYS, before anything else runs (ADR 0007) — is a property of WConvert's own
 * code that a test has to be able to observe. So the two functions that make a
 * hook a hook are here, and nothing else of WordPress's plugin API is.
 *
 * **PRIORITY IS HONOURED**, and that is not decoration either. [[Pro]] replaces
 * free's loader by dequeuing it on the SAME hook at a LATER priority (ADR 0014),
 * so a stub that fired callbacks in registration order would let a swap that
 * only works because Pro's plugin file happens to load second pass as one that
 * works because it asked to run later.
 *
 * @var array<string, list<array{callback: callable, priority: int, order: int}>> $wconvertTestActions
 */
$GLOBALS['wconvertTestActions'] = [];

if (!function_exists('add_action')) {
    function add_action(string $hook, callable $callback, int $priority = 10, int $args = 1): bool
    {
        $GLOBALS['wconvertTestActions'][$hook][] = [
            'callback' => $callback,
            'priority' => $priority,
            // Registration order, so equal priorities keep it — which is what
            // WordPress does and is the half a plain sort would lose.
            'order' => count($GLOBALS['wconvertTestActions'][$hook] ?? []),
        ];

        return true;
    }
}

if (!function_exists('do_action')) {
    /** @param mixed ...$args */
    function do_action(string $hook, ...$args): void
    {
        $callbacks = $GLOBALS['wconvertTestActions'][$hook] ?? [];

        usort(
            $callbacks,
            static fn (array $a, array $b): int => [$a['priority'], $a['order']] <=> [$b['priority'], $b['order']]
        );

        foreach ($callbacks as $registered) {
            $registered['callback'](...$args);
        }
    }
}

/*
 * Which side of wp-admin the request is on, decided by the test.
 *
 * Three of the four service providers branch on it — the loader is enqueued
 * only outside wp-admin, the admin menu only inside it — so a test that boots
 * one has to be able to say which request it is booting for. Nothing else in
 * this suite reaches it: a class that asks WordPress where it is, rather than
 * being told, is a class whose touchpoint should have been passed in.
 */
$GLOBALS['wconvertTestIsAdmin'] = false;

if (!function_exists('is_admin')) {
    function is_admin(): bool
    {
        return (bool) $GLOBALS['wconvertTestIsAdmin'];
    }
}

/*
 * ============================================================================
 * WHO THIS REQUEST IS, DECIDED BY THE TEST.
 * ============================================================================
 * One surface in this plugin checks a capability OUTSIDE the REST layer: the
 * eligibility inspector prints a report of every Optin on the site — published
 * and draft, with the rules behind each — into a front-end page. That gate is
 * the single richest thing WConvert could accidentally put on a public URL,
 * and it is enforced by `current_user_can()` at enqueue rather than by a
 * `permission_callback` a route test would cover.
 *
 * So the suite has to be able to be a logged-out visitor and a subscriber, and
 * assert that neither gets a byte.
 *
 * @var list<string> $wconvertTestCapabilities
 */
$GLOBALS['wconvertTestCapabilities'] = [];
$GLOBALS['wconvertTestBlockTheme'] = false;
$GLOBALS['wp_registered_sidebars'] = [];

if (!function_exists('current_user_can')) {
    /** @param mixed ...$args */
    function current_user_can(string $capability, ...$args): bool
    {
        return in_array($capability, (array) $GLOBALS['wconvertTestCapabilities'], true);
    }
}

if (!function_exists('wp_is_block_theme')) {
    function wp_is_block_theme(): bool
    {
        return (bool) $GLOBALS['wconvertTestBlockTheme'];
    }
}

/*
 * The current user's own address, and only that field.
 *
 * `DestinationController::testSend()` defaults the address a test goes to it,
 * because the merchant pressing the button is who should receive whatever it
 * sends — the lead-magnet email really does deliver — and asking them to type
 * their own address is a step with one correct answer. Empty by default, so a
 * test that cares has to say who it is.
 *
 * @var string $wconvertTestUserEmail
 */
$GLOBALS['wconvertTestUserEmail'] = '';

/**
 * The roles the current visitor holds, decided by the test.
 *
 * The front-end half of the role predicate reads this through
 * {@see \WConvert\Targeting\WpRoleSource}; everything above that seam takes a
 * {@see \WConvert\Targeting\RoleRegistry} it was handed, so this is the one
 * place a role comes from WordPress at all.
 *
 * @var list<string> $wconvertTestUserRoles
 */
$GLOBALS['wconvertTestUserRoles'] = [];

// Declared rather than faked with a `stdClass`, because PHPStan knows
// WordPress's own `wp_get_current_user(): WP_User` and a stub returning
// `object` would make reading the one property WConvert touches an error in a
// file that is right.
if (!class_exists('WP_User')) {
    class WP_User
    {
        public int $ID = 0;

        public string $user_email = '';

        /**
         * The roles this user holds, which is what
         * {@see \WConvert\Targeting\WpRoleSource} reads.
         *
         * A real `WP_User` fills this from the site's own role map; here it is
         * whatever the test said, because the unit under test is the SEAM and
         * not WordPress's user table.
         *
         * @var list<string>
         */
        public array $roles = [];
    }
}

if (!function_exists('wp_get_current_user')) {
    function wp_get_current_user(): WP_User
    {
        $user = new WP_User();
        $user->user_email = (string) $GLOBALS['wconvertTestUserEmail'];
        $user->roles = array_values(array_map('strval', (array) ($GLOBALS['wconvertTestUserRoles'] ?? [])));

        return $user;
    }
}

/*
 * The three request kinds a script tag must never be printed into.
 *
 * A feed, a robots.txt or an oEmbed response is not a page a visitor is
 * looking at, and printing markup into one corrupts it. Both enqueue paths
 * return early on all three, so the suite has to be able to be each of them.
 *
 * @var array<string, bool> $wconvertTestRequestKind
 */
$GLOBALS['wconvertTestRequestKind'] = [];

if (!function_exists('is_feed')) {
    function is_feed(): bool
    {
        return (bool) ($GLOBALS['wconvertTestRequestKind']['is_feed'] ?? false);
    }
}

if (!function_exists('is_robots')) {
    function is_robots(): bool
    {
        return (bool) ($GLOBALS['wconvertTestRequestKind']['is_robots'] ?? false);
    }
}

if (!function_exists('is_embed')) {
    function is_embed(): bool
    {
        return (bool) ($GLOBALS['wconvertTestRequestKind']['is_embed'] ?? false);
    }
}

if (!function_exists('is_preview')) {
    function is_preview(): bool
    {
        return (bool) ($GLOBALS['wconvertTestRequestKind']['is_preview'] ?? false);
    }
}

if (!function_exists('get_the_ID')) {
    function get_the_ID(): int
    {
        return (int) wconvertTestQueried('the_id', wconvertTestQueried('queried_object_id', 0));
    }
}

if (!function_exists('post_password_required')) {
    /** @param int|object|null $post */
    function post_password_required($post = null): bool
    {
        return (bool) wconvertTestQueried('post_password_required', false);
    }
}

if (!function_exists('get_post_meta')) {
    /** @return mixed */
    function get_post_meta(int $post_id, string $key = '', bool $single = false)
    {
        $meta = $GLOBALS['wconvertTestPostMeta'][$post_id] ?? [];
        if ($key === '') {
            return $meta;
        }
        return $single ? ($meta[$key] ?? '') : (isset($meta[$key]) ? [$meta[$key]] : []);
    }
}

if (!class_exists('WP_Block')) {
    class WP_Block
    {
        /** @var array<string, mixed> */
        public array $context = [];

        /** @param array<string, mixed> $context */
        public function __construct(array $context = [])
        {
            $this->context = $context;
        }
    }
}

if (!function_exists('nocache_headers')) {
    /** Recorded rather than sent — headers are not a thing a unit suite has. */
    function nocache_headers(): void
    {
        $GLOBALS['wconvertTestNocache'] = true;
    }
}

/*
 * ============================================================================
 * WORDPRESS'S QUERY STATE, DECIDED BY THE TEST.
 * ============================================================================
 * `RequestContextFactory` is the ONE place in the front-end path that touches
 * WordPress globals — that is what keeps `TargetingEvaluator` pure and lets it
 * be tested with no WordPress at all. The eligibility inspector is the first
 * thing in the suite that has to reach THROUGH it, because its whole design is
 * that the context is the served one rather than one built from a URL
 * (ADR 0048).
 *
 * The defaults are a plain front-page request by an anonymous visitor. A test
 * that wants a different page says so; nothing here guesses.
 *
 * @var array<string, mixed> $wconvertTestQuery
 */
$GLOBALS['wconvertTestQuery'] = [];

/**
 * @param mixed $default
 * @return mixed
 */
function wconvertTestQueried(string $key, $default = false)
{
    return $GLOBALS['wconvertTestQuery'][$key] ?? $default;
}

if (!function_exists('is_singular')) {
    /** @param string|list<string> $post_types */
    function is_singular($post_types = ''): bool
    {
        return (bool) wconvertTestQueried('is_singular');
    }
}

if (!function_exists('is_post_type_archive')) {
    /** @param string|list<string> $post_types */
    function is_post_type_archive($post_types = ''): bool
    {
        return (bool) wconvertTestQueried('is_post_type_archive');
    }
}

if (!function_exists('is_home')) {
    function is_home(): bool
    {
        return (bool) wconvertTestQueried('is_home');
    }
}

if (!function_exists('is_category')) {
    /** @param mixed $category */
    function is_category($category = ''): bool
    {
        return (bool) wconvertTestQueried('is_category');
    }
}

if (!function_exists('is_tag')) {
    /** @param mixed $tag */
    function is_tag($tag = ''): bool
    {
        return (bool) wconvertTestQueried('is_tag');
    }
}

if (!function_exists('is_tax')) {
    /**
     * @param mixed $taxonomy
     * @param mixed $term
     */
    function is_tax($taxonomy = '', $term = ''): bool
    {
        return (bool) wconvertTestQueried('is_tax');
    }
}

if (!function_exists('is_user_logged_in')) {
    function is_user_logged_in(): bool
    {
        return (bool) wconvertTestQueried('is_user_logged_in');
    }
}

if (!function_exists('get_queried_object_id')) {
    function get_queried_object_id(): int
    {
        return (int) wconvertTestQueried('queried_object_id', 0);
    }
}

if (!function_exists('get_queried_object')) {
    /** @return mixed */
    function get_queried_object()
    {
        return wconvertTestQueried('queried_object', null);
    }
}

if (!function_exists('get_post_type')) {
    /**
     * @param mixed $post
     * @return string|false
     */
    function get_post_type($post = null)
    {
        $type = wconvertTestQueried('post_type', false);

        return is_string($type) ? $type : false;
    }
}

if (!function_exists('get_query_var')) {
    /**
     * @param mixed $default_value
     * @return mixed
     */
    function get_query_var(string $query_var, $default_value = '')
    {
        return $GLOBALS['wconvertTestQuery']['vars'][$query_var] ?? $default_value;
    }
}

if (!function_exists('get_object_taxonomies')) {
    /**
     * @param string|list<string>|object $object_type
     * @return list<string>
     */
    function get_object_taxonomies($object_type, string $output = 'names'): array
    {
        return [];
    }
}

if (!function_exists('wp_get_environment_type')) {
    /** WordPress's own default is `production`; a test sets another through the query state. */
    function wp_get_environment_type(): string
    {
        return (string) wconvertTestQueried('environment_type', 'production');
    }
}

if (!function_exists('home_url')) {
    /** The site root, which a subdirectory install makes interesting. */
    function home_url(string $path = '', ?string $scheme = null): string
    {
        return rtrim((string) wconvertTestQueried('home_url', 'https://example.test'), '/') . $path;
    }
}

/*
 * The admin bar, as the one node WConvert puts on it.
 *
 * A `class_alias` would need the real WordPress class; what the suite needs is
 * somewhere for `add_node()` to land, so a test can read what was offered
 * rather than assert that a method was called.
 */
if (!class_exists('WP_Admin_Bar')) {
    class WP_Admin_Bar
    {
        /** @var list<array<string, mixed>> */
        public array $nodes = [];

        /** @param array<string, mixed> $args */
        public function add_node(array $args): void
        {
            $this->nodes[] = $args;
        }
    }
}

if (!function_exists('add_query_arg')) {
    /**
     * Supports both WordPress call forms: `add_query_arg($key, $value, $url)`
     * and `add_query_arg([$key => $value, ...], $url)`.
     *
     * WordPress's own signature is variadic and can read the CURRENT request
     * when called with fewer arguments; nothing here does that, and a stub
     * that pretended to would be modelling a behaviour no caller relies on.
     *
     * @param string|array<string, mixed> $key
     * @param mixed $value
     */
    function add_query_arg(string|array $key, $value = '', ?string $url = null): string
    {
        if (is_array($key)) {
            $target = (string) $value;
            foreach ($key as $param => $val) {
                if ($val === false) {
                    continue;
                }
                $separator = str_contains($target, '?') ? '&' : '?';
                $target .= $separator . rawurlencode((string) $param) . '=' . rawurlencode((string) $val);
            }

            return $target;
        }

        $target = (string) $url;
        $separator = str_contains($target, '?') ? '&' : '?';

        return $target . $separator . rawurlencode($key) . '=' . rawurlencode((string) $value);
    }
}

/*
 * The three wp-admin URL helpers `AdminMenu::settings()` reaches for.
 *
 * They arrive here with `WConvert\Pro\Admin\ProAdminEnqueue`, which is the
 * first thing outside a REST route to ask free for those settings: Pro
 * deregisters free's script and therefore free's inline `window.wconvertAdmin`,
 * so it re-attaches the SAME values to its own handle — and a test of that swap
 * has to be able to build them.
 *
 * `wp_create_nonce()` returns a fixed string rather than a random one: nothing
 * here verifies a nonce, and a stub that produced a different value per call
 * would make the settings unequal between two enqueues that are supposed to be
 * identical.
 */
if (!function_exists('admin_url')) {
    function admin_url(string $path = '', string $scheme = 'admin'): string
    {
        return 'https://example.test/wp-admin/' . ltrim($path, '/');
    }
}

if (!function_exists('wp_create_nonce')) {
    /** @param string|int $action */
    function wp_create_nonce($action = -1): string
    {
        return 'nonce-' . md5((string) $action);
    }
}

if (!function_exists('get_privacy_policy_url')) {
    function get_privacy_policy_url(): string
    {
        return $GLOBALS['wconvertTestPrivacyPolicyUrl'] ?? '';
    }
}

if (!function_exists('remove_all_actions')) {
    function remove_all_actions(string $hook, ?int $priority = null): bool
    {
        unset($GLOBALS['wconvertTestActions'][$hook]);

        return true;
    }
}

/*
 * The script queue, recorded rather than performed.
 *
 * WordPress has no other seam for "what will this page load". [[Pro]] ships a
 * COMPLETE replacement loader and dequeues free's, and the property that
 * matters — **exactly one loader on the page, whatever an aggregating
 * optimizer then does to it** (ADR 0004, ADR 0014) — is a property of this
 * queue at the moment `wp_enqueue_scripts` finishes. An optimizer only ever
 * sees the queue's output, so a queue holding one loader cannot become a page
 * holding two.
 *
 * **REGISTERED AND ENQUEUED ARE TWO SETS, and that is the whole reason this is
 * not one array.** WordPress prints the registered DEPENDENCIES of anything
 * queued, so a handle that is dequeued but still registered comes back the
 * moment one other script declares it — which is why Pro deregisters as well
 * as dequeues, and why a stub that conflated the two would let that line be
 * deleted with every test still green. It was, and they did.
 *
 * What is still simpler than the real thing: dependencies are recorded and
 * never resolved, so nothing here can prove the resurrection itself. That
 * needs real `WP_Dependencies`, and `bin/verify-loader-replacement.php` is
 * where it is proven.
 *
 * @var array{registered: array<string, array{src: string, deps: list<string>, ver: mixed}>, enqueued: array<string, true>} $wconvertTestScripts
 */
$GLOBALS['wconvertTestScripts'] = ['registered' => [], 'enqueued' => []];

if (!function_exists('wp_register_script')) {
    /**
     * @param list<string> $deps
     * @param string|false|null $ver
     * @param array<string, mixed>|bool $args
     */
    function wp_register_script(
        string $handle,
        string $src = '',
        array $deps = [],
        $ver = false,
        $args = false
    ): bool {
        $GLOBALS['wconvertTestScripts']['registered'][$handle] = ['src' => $src, 'deps' => $deps, 'ver' => $ver];

        return true;
    }
}

if (!function_exists('wp_enqueue_script')) {
    /**
     * A `$src` registers as well as enqueues, exactly as WordPress's does —
     * which is why nothing in WConvert calls `wp_register_script()` directly.
     *
     * @param list<string> $deps
     * @param string|false|null $ver
     * @param array<string, mixed>|bool $args
     */
    function wp_enqueue_script(
        string $handle,
        string $src = '',
        array $deps = [],
        $ver = false,
        $args = false
    ): void {
        if ($src !== '') {
            wp_register_script($handle, $src, $deps, $ver, $args);
        }

        $GLOBALS['wconvertTestScripts']['enqueued'][$handle] = true;
    }
}

if (!function_exists('wp_dequeue_script')) {
    /** Out of the queue. STILL REGISTERED — that is the point of the pair. */
    function wp_dequeue_script(string $handle): void
    {
        unset($GLOBALS['wconvertTestScripts']['enqueued'][$handle]);
    }
}

if (!function_exists('wp_deregister_script')) {
    /** Registration gone. WordPress does not dequeue it here either. */
    function wp_deregister_script(string $handle): void
    {
        unset($GLOBALS['wconvertTestScripts']['registered'][$handle]);
    }
}

if (!function_exists('wp_script_is')) {
    function wp_script_is(string $handle, string $list = 'enqueued'): bool
    {
        $set = $list === 'registered' ? 'registered' : 'enqueued';

        return isset($GLOBALS['wconvertTestScripts'][$set][$handle]);
    }
}

/*
 * THE STYLE QUEUE, WHICH IS THE SAME PAIR OF SETS ONE REGISTRY OVER.
 *
 * `WConvert\Assets\ViteHelper` registers one stylesheet per admin handle, and
 * [[Pro]] replaces free's admin bundle — so it has to take free's SHEET as well
 * as free's script (`WConvert\Pro\Admin\ProAdminEnqueue`). Leaving free's
 * would load two Tailwind sheets that differ only in which tree they were
 * scanned from, the later one winning by cascade rather than by decision.
 *
 * Modelled as two sets for the reason the script queue is: dequeue and
 * deregister are different operations, and a stub holding one array makes them
 * the same `unset()` — which is how the script version of this assertion sat
 * inert until somebody noticed.
 *
 * @var array{registered: array<string, array{src: string, ver: mixed}>, enqueued: array<string, true>} $wconvertTestStyles
 */
$GLOBALS['wconvertTestStyles'] = ['registered' => [], 'enqueued' => []];

if (!function_exists('wp_enqueue_style')) {
    /**
     * @param list<string> $deps
     * @param string|false|null $ver
     */
    function wp_enqueue_style(string $handle, string $src = '', array $deps = [], $ver = false, string $media = 'all'): void
    {
        if ($src !== '') {
            $GLOBALS['wconvertTestStyles']['registered'][$handle] = ['src' => $src, 'ver' => $ver];
        }

        $GLOBALS['wconvertTestStyles']['enqueued'][$handle] = true;
    }
}

if (!function_exists('wp_register_style')) {
    /**
     * @param list<string> $deps
     * @param string|false|null $ver
     */
    function wp_register_style(string $handle, string $src, array $deps = [], $ver = false, string $media = 'all'): bool
    {
        $GLOBALS['wconvertTestStyles']['registered'][$handle] = ['src' => $src, 'ver' => $ver];

        return true;
    }
}

if (!function_exists('wp_dequeue_style')) {
    /** Out of the queue. STILL REGISTERED — that is the point of the pair. */
    function wp_dequeue_style(string $handle): void
    {
        unset($GLOBALS['wconvertTestStyles']['enqueued'][$handle]);
    }
}

if (!function_exists('wp_deregister_style')) {
    function wp_deregister_style(string $handle): void
    {
        unset($GLOBALS['wconvertTestStyles']['registered'][$handle]);
    }
}

if (!function_exists('wp_style_is')) {
    function wp_style_is(string $handle, string $list = 'enqueued'): bool
    {
        $set = $list === 'registered' ? 'registered' : 'enqueued';

        return isset($GLOBALS['wconvertTestStyles'][$set][$handle]);
    }
}

if (!function_exists('wp_enqueue_media')) {
    function wp_enqueue_media(): void
    {
    }
}

/*
 * The JSON catalogue WordPress would serve for a handle and a domain.
 *
 * Returns nothing by default, which is the untranslated locale — the normal
 * case, and the one `ViteHelper::inlineTranslations()` has to stay silent on.
 * A test that wants a catalogue puts it here.
 *
 * @var array<string, string> $wconvertTestScriptCatalogues Keyed "handle|domain".
 */
$GLOBALS['wconvertTestScriptCatalogues'] = [];

if (!function_exists('load_script_textdomain')) {
    /** @return string|false */
    function load_script_textdomain(string $handle, string $domain = 'default', string $path = '')
    {
        return $GLOBALS['wconvertTestScriptCatalogues'][$handle . '|' . $domain] ?? false;
    }
}

if (!function_exists('esc_js')) {
    function esc_js(string $text): string
    {
        return str_replace(["\\", "'", '"'], ["\\\\", "\\'", '\\"'], $text);
    }
}

/*
 * The registrations the two `inline` authoring surfaces make, recorded rather
 * than performed.
 *
 * A shortcode tag and a block name are both site-wide globals, and both go
 * wrong the same silent way: registered under a word that is not the one the
 * other half reads. So what a test needs to see is the NAME each was filed
 * under, which is what these keep.
 *
 * @var array<string, callable> $wconvertTestShortcodes
 * @var array<string, array<string, mixed>> $wconvertTestBlocks
 * @var array<string, list<array{data: string, position: string}>> $wconvertTestInlineScripts
 * @var array<string, string> $wconvertTestScriptTranslations
 */
$GLOBALS['wconvertTestShortcodes'] = [];
$GLOBALS['wconvertTestBlocks'] = [];
$GLOBALS['wconvertTestInlineScripts'] = [];
$GLOBALS['wconvertTestScriptTranslations'] = [];

if (!function_exists('add_shortcode')) {
    function add_shortcode(string $tag, callable $callback): void
    {
        $GLOBALS['wconvertTestShortcodes'][$tag] = $callback;
    }
}

if (!function_exists('register_block_type')) {
    /**
     * WordPress resolves a DIRECTORY to the `block.json` inside it and merges
     * `$args` OVER the metadata, which is the shape WConvert relies on: the
     * name and the one attribute are declared in the file the editor bundle
     * imports, and PHP supplies only the `render_callback` that metadata
     * cannot carry. Reading the file here rather than taking the path on trust
     * is what lets a test see the name the EDITOR will use.
     *
     * @param array<string, mixed> $args
     * @return array<string, mixed>
     */
    function register_block_type(string $nameOrPath, array $args = []): array
    {
        $metadata = [];
        $file = rtrim($nameOrPath, '/') . '/block.json';

        if (is_file($file)) {
            $decoded = json_decode((string) file_get_contents($file), true);
            $metadata = is_array($decoded) ? $decoded : [];
        } else {
            $metadata = ['name' => $nameOrPath];
        }

        $block = array_merge($metadata, $args);

        $GLOBALS['wconvertTestBlocks'][(string) ($block['name'] ?? '')] = $block;

        return $block;
    }
}

if (!function_exists('wp_add_inline_script')) {
    function wp_add_inline_script(string $handle, string $data, string $position = 'after'): bool
    {
        $GLOBALS['wconvertTestInlineScripts'][$handle][] = ['data' => $data, 'position' => $position];

        return true;
    }
}

if (!function_exists('wp_set_script_translations')) {
    function wp_set_script_translations(string $handle, string $domain = 'default', string $path = ''): bool
    {
        $GLOBALS['wconvertTestScriptTranslations'][$handle] = $domain;

        return true;
    }
}

if (!function_exists('esc_url')) {
    function esc_url(string $url): string
    {
        return htmlspecialchars($url, ENT_QUOTES);
    }
}

/*
 * WordPress's `parse_url()`, which is what the two scheme guards call.
 *
 * The plugin uses `wp_parse_url()` rather than `parse_url()` because wp.org's
 * Plugin Check requires it (#60) — WordPress wraps the PHP function to make
 * protocol-relative and root-relative URLs parse consistently across PHP
 * versions, by prefixing a placeholder scheme and host and then unsetting
 * them again. This is that behaviour for the one component WConvert asks for.
 *
 * The prefixing is not decoration here: `//evil.example/x` has no scheme to
 * PHP either, and both callers treat "no scheme" as "relative, therefore
 * safe". A stub that skipped the wrapper would agree with the plugin by
 * accident on exactly the inputs where the wrapper is doing the work.
 */
if (!function_exists('wp_parse_url')) {
    /** @return array<string, int|string>|string|int|false|null */
    function wp_parse_url(string $url, int $component = -1)
    {
        $unset = [];

        if (str_starts_with($url, '//')) {
            $unset = ['scheme'];
            $url = 'placeholder:' . $url;
        } elseif (str_starts_with($url, '/')) {
            $unset = ['scheme', 'host'];
            $url = 'placeholder://placeholder' . $url;
        }

        $parts = parse_url($url);

        // `false` whatever was asked for, exactly as WordPress returns it: it
        // bails on a parsing failure before it looks at $component at all.
        if (!is_array($parts)) {
            return false;
        }

        foreach ($unset as $key) {
            unset($parts[$key]);
        }

        if ($component === -1) {
            return $parts;
        }

        $keys = [
            PHP_URL_SCHEME => 'scheme',
            PHP_URL_HOST => 'host',
            PHP_URL_PORT => 'port',
            PHP_URL_USER => 'user',
            PHP_URL_PASS => 'pass',
            PHP_URL_PATH => 'path',
            PHP_URL_QUERY => 'query',
            PHP_URL_FRAGMENT => 'fragment',
        ];

        return $parts[$keys[$component] ?? ''] ?? null;
    }
}

/*
 * REST route registration, recorded rather than performed.
 *
 * The capture route's `args` is deliberately almost empty: declaring
 * `'type' => 'boolean'` for `consent` would run
 * `rest_sanitize_value_from_schema`, which coerces `"true"`, `"on"` and `"1"`
 * into `true` — and a lenient read is an optional consent checkbox by another
 * name (ADR 0032). That is a property of the REGISTRATION, invisible to every
 * test that goes through the form, so it needs a way to be asserted.
 *
 * @var list<array{namespace: string, route: string, args: array<mixed>}> $wconvertTestRoutes
 */
$GLOBALS['wconvertTestRoutes'] = [];

if (!function_exists('register_rest_route')) {
    /** @param array<mixed> $args */
    function register_rest_route(string $namespace, string $route, array $args = []): bool
    {
        $GLOBALS['wconvertTestRoutes'][] = ['namespace' => $namespace, 'route' => $route, 'args' => $args];

        return true;
    }
}

/*
 * TRANSLATION — AND WHETHER IT IS ALLOWED TO HAPPEN YET.
 *
 * WordPress refuses to translate before `init`. A `__()` on `plugins_loaded`
 * makes it load a text domain early, and since 6.7 that prints
 * `_load_textdomain_just_in_time was called incorrectly` — DURING
 * `plugins_loaded`, so output starts before `<!DOCTYPE html>` and nothing
 * after it can set a header. The string does not come back translated either,
 * because it was asked for before there was a domain to translate it against.
 *
 * This suite has no `init` and no text domain, so a passthrough `__()` cannot
 * fail on that and did not: fifty-seven [[Playbook]] strings were translated
 * on every request, on every install, with the whole suite green (#52).
 *
 * So the suite carries the one fact WordPress would have carried — whether
 * `init` has fired — and the stubs below refuse while it has not. It is TRUE
 * here, because everything else in this suite is testing code that legitimately
 * runs after `init`; the test that boots a service provider turns it off for
 * the duration and any translation on that path throws with the string that
 * asked for it.
 *
 * **Every translating stub in this file must go through the gate**, and which
 * ones those are is not a list anyone keeps by hand: `NothingTranslatesAtBootTest`
 * reads the shipped source for the i18n functions WConvert actually calls and
 * fails on one this file stubs without gating. An ungated `_x()` added for a
 * caller nobody thought about is how #52 comes back with the suite green.
 */
$GLOBALS['wconvertTestInitHasFired'] = true;

/**
 * The one gate every translating stub below goes through.
 *
 * Not wrapped in `function_exists()` like the WordPress stubs around it: those
 * guard against a name WordPress may already own, and this name is the suite's
 * own.
 *
 * It throws rather than recording, because the stack trace is the whole answer:
 * what is wanted is the file and line that asked, and a counter read after the
 * fact has lost it. **It also fails closed** — an unset flag refuses rather than
 * translating, on the same posture `bin/verify-source-contract.sh` takes when it
 * cannot inspect a tree. A gate whose default is "allowed" is the gate that was
 * missing.
 */
function wconvert_test_translate(string $text): string
{
    if (($GLOBALS['wconvertTestInitHasFired'] ?? false) !== true) {
        throw new RuntimeException(sprintf(
            'WConvert asked to translate "%s" before `init`. WordPress answers that with '
            . '"_load_textdomain_just_in_time was called incorrectly", printed mid-request (#52).',
            $text
        ));
    }

    return $GLOBALS['wconvertTestTranslations'][$text] ?? $text;
}

if (!function_exists('__')) {
    function __(string $text, string $domain = 'default'): string
    {
        return wconvert_test_translate($text);
    }
}

/*
 * Plugin activation and deactivation, recorded rather than performed.
 *
 * [[Pro]] going on or off is what changes which loader a page enqueues
 * (ADR 0014), so "activating or deactivating Pro purges the page cache" is a
 * claim about a REGISTRATION — invisible to any test that calls the purge
 * itself. Recording the callback is the only way to assert it is hung on both
 * moments rather than on one.
 *
 * @var array<string, list<callable>> $wconvertTestLifecycle
 */
$GLOBALS['wconvertTestLifecycle'] = ['activate' => [], 'deactivate' => []];

if (!function_exists('register_activation_hook')) {
    function register_activation_hook(string $file, callable $callback): void
    {
        $GLOBALS['wconvertTestLifecycle']['activate'][] = $callback;
    }
}

if (!function_exists('register_deactivation_hook')) {
    function register_deactivation_hook(string $file, callable $callback): void
    {
        $GLOBALS['wconvertTestLifecycle']['deactivate'][] = $callback;
    }
}

// Where Pro's plugin file is, which `pro/src/constants.php` defines at load
// time and which nothing in the unit suite loads that file to get — it calls
// `plugin_dir_url()`, which is more of WordPress than this bootstrap carries.
// It is the file Pro hangs its two lifecycle hooks on.
defined('WCONVERT_PRO_MAIN_FILE') || define('WCONVERT_PRO_MAIN_FILE', dirname(__DIR__) . '/pro/wconvert-pro.php');

// Pro's tree, and where it is served from. `ProServiceProvider` passes both to
// the loader replacement rather than letting it read the constants itself, so
// only a test that takes Pro's registrations AS THEY SHIP reaches these — which
// is the boot test, and it is why they are here rather than in that file.
// The URL is a plausible string and not a real one: nothing that boots asks
// what it resolves to, and `plugin_dir_url()` is more of WordPress than this
// bootstrap carries.
defined('WCONVERT_PRO_DIR') || define('WCONVERT_PRO_DIR', dirname(__DIR__) . '/pro/');
defined('WCONVERT_PRO_URL') || define('WCONVERT_PRO_URL', 'https://example.test/wp-content/plugins/wconvert-pro/');

// The free plugin's own version, which `src/constants.php` defines at load time
// and which nothing in the unit suite loads that file to get. It reaches
// `_doing_it_wrong()` as the "since" argument.
defined('WCONVERT_VERSION') || define('WCONVERT_VERSION', '1.0.0');

// The plugin directory, which `src/constants.php` defines at load time and
// which is the default argument of every `fromManifest()` and `fromDirectory()`
// in the tree. Most tests pass their own directory and never reach it; the one
// that boots the service providers takes the registrations AS THEY SHIP, which
// means the real manifests and the real Playbook files — a boot that built
// fixtures would prove nothing about what the shipped one builds.
//
// The cost, stated: an undefined constant used to be a fatal, so a test that
// forgot to pass its own directory failed loudly. It now falls through to this
// one. Nothing relied on that fatal, and the alternative — overriding four
// services with the same directory this constant holds — buys the signal back
// by weakening the one claim the boot test exists to make.
defined('WCONVERT_DIR') || define('WCONVERT_DIR', dirname(__DIR__) . '/');
defined('WCONVERT_MAIN_FILE') || define('WCONVERT_MAIN_FILE', WCONVERT_DIR . 'wconvert.php');

// And where it is on the web, which is what an enqueue turns a path into.
//
// It was not needed until the eligibility inspector: every other enqueue path
// in this suite returns before it reaches a URL, because the bundle it looks
// for is gitignored and a clean checkout has none. The inspector's test asserts
// the OPPOSITE — that an administrator who asked gets through — so on a machine
// that has run the build it reaches the enqueue, and a suite whose result
// depended on whether `npm run build` had been run is worse than either answer.
defined('WCONVERT_URL') || define('WCONVERT_URL', 'https://example.test/wp-content/plugins/wconvert/');

// WordPress's own time constants, which any plugin may assume are defined.
defined('HOUR_IN_SECONDS') || define('HOUR_IN_SECONDS', 3600);
defined('DAY_IN_SECONDS') || define('DAY_IN_SECONDS', 86400);

/*
 * A UTC MySQL datetime in the site's own timezone.
 *
 * The identity is not a shortcut: `current_time()` above answers as though the
 * site were on UTC, so a `get_date_from_gmt()` that shifted would make the two
 * stubs disagree about what time it is — and the lead log renders a group's
 * `latest_at` beside a Lead's `created_at`, which is exactly where a
 * disagreement would show.
 */
if (!function_exists('get_date_from_gmt')) {
    function get_date_from_gmt(string $datetime, string $format = 'Y-m-d H:i:s'): string
    {
        return gmdate($format, (int) strtotime($datetime . ' UTC'));
    }
}

/*
 * The inverse of the stub above, and identical for the same reason: this
 * suite's clock is UTC throughout, so the two must agree about what time it
 * is. Bulk re-push turns a Destination's `last_success_at` — written by
 * `current_time('mysql')`, in the SITE's zone — into the real epoch a ULID
 * boundary is built from, and only WordPress knows the offset (ADR 0008).
 */
if (!function_exists('get_gmt_from_date')) {
    function get_gmt_from_date(string $datetime, string $format = 'Y-m-d H:i:s'): string
    {
        return gmdate($format, (int) strtotime($datetime . ' UTC'));
    }
}

/*
 * The filter hook, alongside the action hook above.
 *
 * WordPress's personal-data exporter and eraser are REGISTRATIONS on
 * `wp_privacy_personal_data_exporters` / `_erasers` — a filter each — so the
 * only way to assert WConvert registers one, and exactly one, is to be able to
 * run the filter (ADR 0018).
 *
 * @var array<string, list<callable>> $wconvertTestFilters
 */
$GLOBALS['wconvertTestFilters'] = [];

if (!function_exists('add_filter')) {
    function add_filter(string $hook, callable $callback, int $priority = 10, int $args = 1): bool
    {
        $GLOBALS['wconvertTestFilters'][$hook][] = $callback;

        return true;
    }
}

if (!function_exists('apply_filters')) {
    /**
     * @param mixed $value
     * @param mixed ...$args
     * @return mixed
     */
    function apply_filters(string $hook, $value, ...$args)
    {
        foreach ($GLOBALS['wconvertTestFilters'][$hook] ?? [] as $callback) {
            $value = $callback($value, ...$args);
        }

        return $value;
    }
}

/*
 * The privacy-policy suggestion, recorded rather than performed.
 *
 * @var list<array{plugin: string, content: string}> $wconvertTestPolicyContent
 */
$GLOBALS['wconvertTestPolicyContent'] = [];

if (!function_exists('wp_add_privacy_policy_content')) {
    function wp_add_privacy_policy_content(string $pluginName, string $policyText): void
    {
        $GLOBALS['wconvertTestPolicyContent'][] = ['plugin' => $pluginName, 'content' => $policyText];
    }
}

if (!function_exists('esc_html')) {
    function esc_html(string $text): string
    {
        return htmlspecialchars($text, ENT_QUOTES);
    }
}

if (!function_exists('esc_attr')) {
    function esc_attr(string $text): string
    {
        return htmlspecialchars($text, ENT_QUOTES);
    }
}

if (!function_exists('esc_url_raw')) {
    function esc_url_raw(string $url): string
    {
        return $url;
    }
}

if (!function_exists('wp_strip_all_tags')) {
    /** WordPress's own: script and style go with their contents, then every tag, then the ends. */
    function wp_strip_all_tags(string $text, bool $remove_breaks = false): string
    {
        $text = strip_tags((string) preg_replace('@<(script|style)[^>]*?>.*?</\\1>@si', '', $text));
        if ($remove_breaks) {
            $text = (string) preg_replace('/[\r\n\t ]+/', ' ', $text);
        }

        return trim($text);
    }
}

if (!function_exists('sanitize_key')) {
    function sanitize_key(string $key): string
    {
        return (string) preg_replace('/[^a-z0-9_\-]/', '', strtolower($key));
    }
}

/*
 * WordPress's inline and external script tags, in the shape 6.8 prints them:
 * attributes through esc_attr(), a boolean attribute as its bare name, and an
 * inline body padded with a newline either side. Newer WordPress builds the same
 * markup with the HTML API.
 */
if (!function_exists('wp_sanitize_script_attributes')) {
    /** @param array<string, string|bool> $attributes */
    function wp_sanitize_script_attributes(array $attributes): string
    {
        $html = '';
        foreach ($attributes as $name => $value) {
            if (is_bool($value)) {
                $html .= $value ? ' ' . $name : '';
            } else {
                $html .= sprintf(' %s="%s"', $name, esc_attr($value));
            }
        }

        return $html;
    }
}

if (!function_exists('wp_get_inline_script_tag')) {
    /** @param array<string, string|bool> $attributes */
    function wp_get_inline_script_tag(string $data, array $attributes = []): string
    {
        return sprintf("<script%s>\n%s\n</script>\n", wp_sanitize_script_attributes($attributes), trim($data, "\n\r "));
    }
}

if (!function_exists('wp_get_script_tag')) {
    /** @param array<string, string|bool> $attributes */
    function wp_get_script_tag(array $attributes): string
    {
        return sprintf("<script%s></script>\n", wp_sanitize_script_attributes($attributes));
    }
}

/*
 * The filesystem helpers, performed. WordPress's are thin wrappers over the
 * same PHP calls; these drop the filters and the permission inheritance.
 */
if (!function_exists('wp_delete_file')) {
    function wp_delete_file(string $file): bool
    {
        return @unlink($file);
    }
}

if (!function_exists('wp_mkdir_p')) {
    function wp_mkdir_p(string $target): bool
    {
        return is_dir($target) || mkdir($target, 0755, true);
    }
}

if (!function_exists('wp_is_writable')) {
    function wp_is_writable(string $path): bool
    {
        return is_writable($path);
    }
}

if (!function_exists('get_temp_dir')) {
    function get_temp_dir(): string
    {
        return rtrim(sys_get_temp_dir(), '/') . '/';
    }
}

if (!function_exists('esc_html__')) {
    function esc_html__(string $text, string $domain = 'default'): string
    {
        return htmlspecialchars(wconvert_test_translate($text), ENT_QUOTES);
    }
}

if (!function_exists('_n')) {
    function _n(string $single, string $plural, int $number, string $domain = 'default'): string
    {
        return wconvert_test_translate($number === 1 ? $single : $plural);
    }
}

if (!function_exists('_x')) {
    function _x(string $text, string $context, string $domain = 'default'): string
    {
        return wconvert_test_translate($text);
    }
}

if (!function_exists('get_locale')) {
    function get_locale(): string
    {
        return $GLOBALS['wconvertTestLocale'] ?? '';
    }
}

if (!function_exists('number_format_i18n')) {
    function number_format_i18n(float $number, int $decimals = 0): string
    {
        return number_format($number, $decimals);
    }
}

if (!function_exists('sanitize_text_field')) {
    function sanitize_text_field(string $value): string
    {
        return trim((string) preg_replace('/[\r\n\t]+|<[^>]*>/', '', $value));
    }
}

if (!function_exists('sanitize_email')) {
    function sanitize_email(string $email): string
    {
        return (string) filter_var(trim($email), FILTER_SANITIZE_EMAIL);
    }
}

/*
 * WP-Cron, recorded rather than performed.
 *
 * The retention pruner runs on a WordPress schedule, and "the job is
 * registered from day one and is a no-op with no period configured" is an
 * acceptance criterion about the REGISTRATION — which is invisible to any test
 * that calls the job directly.
 *
 * @var array<string, int> $wconvertTestSchedule
 */
$GLOBALS['wconvertTestSchedule'] = [];

if (!function_exists('wp_next_scheduled')) {
    /** @param array<mixed> $args */
    function wp_next_scheduled(string $hook, array $args = []): int|false
    {
        return $GLOBALS['wconvertTestSchedule'][$hook] ?? false;
    }
}

if (!function_exists('wp_schedule_event')) {
    /** @param array<mixed> $args */
    function wp_schedule_event(int $timestamp, string $recurrence, string $hook, array $args = []): bool
    {
        $GLOBALS['wconvertTestSchedule'][$hook] = $timestamp;

        return true;
    }
}

if (!function_exists('wp_schedule_single_event')) {
    /** @param array<mixed> $args */
    function wp_schedule_single_event(int $timestamp, string $hook, array $args = []): bool
    {
        $GLOBALS['wconvertTestSchedule'][$hook] = $timestamp;

        return true;
    }
}

if (!function_exists('wp_clear_scheduled_hook')) {
    /** @param array<mixed> $args Ignored: the record is per hook. */
    function wp_clear_scheduled_hook(string $hook, array $args = [], bool $wp_error = false): int
    {
        $had = isset($GLOBALS['wconvertTestSchedule'][$hook]);
        unset($GLOBALS['wconvertTestSchedule'][$hook]);

        return $had ? 1 : 0;
    }
}

if (!function_exists('wp_unschedule_hook')) {
    function wp_unschedule_hook(string $hook, bool $wp_error = false): int
    {
        return wp_clear_scheduled_hook($hook);
    }
}

/*
 * `_doing_it_wrong()`, recorded rather than performed.
 *
 * It is WordPress's own channel for "a plugin called this wrong", and it is
 * where a registry says out loud that it refused an entry — a rejection is an
 * AUTHORING error, so it goes where an author is working rather than into an
 * admin notice a merchant cannot act on. The real function triggers a PHP
 * notice under `WP_DEBUG`, which PHPUnit would report as a failure on the
 * tests that deliberately register a bad entry; recording it instead is what
 * lets "not silent" be asserted rather than asserted-about.
 *
 * @var list<array{where: string, message: string}> $wconvertTestDoingItWrong
 */
$GLOBALS['wconvertTestDoingItWrong'] = [];

if (!function_exists('_doing_it_wrong')) {
    function _doing_it_wrong(string $function, string $message, string|false|null $version = null): void
    {
        $GLOBALS['wconvertTestDoingItWrong'][] = ['where' => $function, 'message' => $message];
    }
}

/*
 * The keyed hash core uses for its own flood control, and WConvert uses for
 * the beacon's rate limit.
 *
 * A fixed salt rather than a random one: the assertion that matters is that
 * the transient key is DERIVED from the address and does not CONTAIN it, and a
 * key that changed between two calls in one test would make that unassertable.
 * The real function is an HMAC on the site's own salts, which is what makes a
 * production key unreversible and uncorrelatable across sites.
 */
if (!function_exists('wp_hash')) {
    function wp_hash(string $data, string $scheme = 'auth'): string
    {
        return hash_hmac('md5', $data, 'wconvert-test-salt-' . $scheme);
    }
}

/*
 * The site's timezone — UTC here, like every other clock in this file.
 *
 * That is deliberate and it is also why NO test in this suite proves anything
 * about timezones through it. `stat_date` is the site's day rather than UTC's,
 * and a stub that answers UTC cannot tell the two apart — so the arithmetic
 * lives in `WConvert\Stats\StatDay::of()`, which takes the zone as an argument
 * and is proven against real non-UTC zones with no WordPress in sight, and the
 * one line that ASKS WordPress for the zone is proven against a real site's
 * `timezone_string` in `bin/verify-stats.php`.
 *
 * What this stub is for is the tests that must call through a code path
 * containing that line while asserting something else entirely — the beacon's
 * filtering, its rate limit, its published-set check.
 */
/*
 * `human_time_diff()`, ported bracket for bracket from core.
 *
 * ============================================================================
 * A FORMATTER, NOT A CLOCK — WHICH IS WHY THIS ONE MAY BE STUBBED.
 * ============================================================================
 * `WConvert\Stats\StatDay`'s docblock states the bootstrap's rule about time:
 * a seam built on a stubbed clock proves nothing about timezones, because the
 * test agrees with the bootstrap rather than with WordPress. That rule is
 * about the ANSWER; this function does not compute one. It renders a duration
 * somebody else computed, and what
 * `WConvert\Frontend\InspectorSchedules` is proven on is which boundary
 * lands in which key — the arithmetic, not the words.
 *
 * The brackets are core's own (minute / hour / day / week / month / year, each
 * rounded and floored at one) so the strings a test asserts are the strings a
 * real site prints. Core's `apply_filters('human_time_diff', ...)` is included
 * for the same reason. The real function is exercised on a real WordPress by
 * `bin/verify-schedule.php`, which is the arrangement `bin/verify-stats.php`
 * has with `wp_timezone()`.
 */
if (!function_exists('human_time_diff')) {
    function human_time_diff(int $from, int $to = 0): string
    {
        $to = $to === 0 ? time() : $to;
        $diff = abs($to - $from);

        /** @var list<array{int, string, string}> $brackets */
        $brackets = [
            [3600, '%s min', '%s mins'],
            [86400, '%s hour', '%s hours'],
            [604800, '%s day', '%s days'],
            [2592000, '%s week', '%s weeks'],
            [31536000, '%s month', '%s months'],
        ];

        $unit = 60;
        $single = '%s year';
        $plural = '%s years';
        $size = 31536000;

        foreach ($brackets as [$ceiling, $one, $many]) {
            if ($diff < $ceiling) {
                $single = $one;
                $plural = $many;
                $size = $unit;

                break;
            }

            $unit = $ceiling;
        }

        $count = max(1, (int) round($diff / $size));

        return apply_filters('human_time_diff', sprintf(_n($single, $plural, $count), (string) $count), $diff, $from, $to);
    }
}

if (!function_exists('wp_timezone')) {
    function wp_timezone(): DateTimeZone
    {
        return new DateTimeZone($GLOBALS['wconvertTestTimezoneString'] ?? 'UTC');
    }
}

// Admin settings serialize the site's timezone label; this configurable value
// also drives wp_timezone() above, as it does in WordPress.
if (!function_exists('wp_timezone_string')) {
    function wp_timezone_string(): string
    {
        return $GLOBALS['wconvertTestTimezoneString'] ?? 'UTC';
    }
}

/*
 * `$wpdb`, as much of it as `WConvert\Database\WpdbConnection` touches.
 *
 * A class rather than a function stub because that class is PASSED IN — which
 * is the bootstrap's own rule about what may be stubbed, satisfied rather than
 * bent. It records what it was handed and performs nothing, so a test can
 * assert the thing no other test in this suite can see: what actually reached
 * `prepare()`, in the order it reached it.
 *
 * That is the shape of the bug #25 shipped. `prepare()` binds by APPEARANCE,
 * so a query naming its table twice and passing both tables in front of the
 * values filters on a table name and selects `FROM` an Optin id. It failed
 * loudly against a real database and silently against a fake that ignores SQL
 * text.
 */
defined('ARRAY_A') || define('ARRAY_A', 'ARRAY_A');

if (!class_exists('wpdb')) {
    class wpdb
    {
        public string $prefix = 'wp_';

        public string $last_error = '';

        /** @var list<array{sql: string, args: list<mixed>}> */
        public array $prepared = [];

        /** @var list<string> */
        public array $queries = [];

        /**
         * @param mixed ...$args
         */
        public function prepare(string $query, ...$args): string
        {
            $this->prepared[] = ['sql' => $query, 'args' => array_values($args)];

            return $query;
        }

        public function esc_like(string $text): string
        {
            return addcslashes($text, '_%\\');
        }

        public function get_var(string $sql): mixed
        {
            $this->queries[] = $sql;
            return null;
        }

        /** @return list<mixed> */
        public function get_col(string $sql): array
        {
            $this->queries[] = $sql;
            return [];
        }

        public function query(string $sql): int|false
        {
            $this->queries[] = $sql;

            return 1;
        }

        /**
         * @return list<array<string, string|null>>
         */
        public function get_results(string $sql, string $output = 'OBJECT'): ?array
        {
            $this->queries[] = $sql;

            return [];
        }

        /**
         * @return array<string, string|null>|null
         */
        public function get_row(string $sql, string $output = 'OBJECT'): ?array
        {
            $this->queries[] = $sql;

            return null;
        }

        /**
         * @param array<string, mixed> $data
         */
        public function insert(string $table, array $data): int|false
        {
            return 1;
        }

        /**
         * @param array<string, mixed> $data
         * @param array<string, mixed> $where
         */
        public function update(string $table, array $data, array $where): int|false
        {
            return 1;
        }
    }
}

/*
 * `WP_REST_Response` and `WP_Error`, as much of each as a controller's return
 * value needs.
 *
 * Classes rather than function stubs, on the same footing as `wpdb` above and
 * for the same reason: they are what the code under test CONSTRUCTS, and there
 * is no way to pass a return type in. Every other Rest test in this suite
 * asserts on the REGISTRATION and never calls a callback, which is why nothing
 * needed these until a route had a payload worth asserting on — the
 * [[Destination]] read, whose guarantee is that a credential never appears in
 * it (#4).
 *
 * Deliberately minimal. A controller that needed more of WordPress's REST
 * layer than a status and a body is a controller with logic that should have
 * been somewhere testable.
 */
if (!class_exists('WP_REST_Response')) {
    class WP_REST_Response
    {
        /**
         * @param mixed $data
         * @param array<string, string> $headers
         */
        public function __construct(private $data = null, private int $status = 200, private array $headers = [])
        {
        }

        /** @return mixed */
        public function get_data()
        {
            return $this->data;
        }

        public function header(string $key, string $value): void { $this->headers[$key] = $value; }

        public function get_status(): int
        {
            return $this->status;
        }

        /** @return array<string, string> */
        public function get_headers(): array
        {
            return $this->headers;
        }
    }
}

if (!class_exists('WP_Error')) {
    class WP_Error
    {
        /** @param array<string, mixed> $data */
        public function __construct(
            private string $code = '',
            private string $message = '',
            private array $data = []
        ) {
        }

        public function get_error_code(): string
        {
            return $this->code;
        }

        public function get_error_message(): string
        {
            return $this->message;
        }

        /** @return array<string, mixed> */
        public function get_error_data(): array
        {
            return $this->data;
        }
    }
}

/*
 * The public post types, as objects with labels.
 *
 * `RuleCatalogue` resolves the options for a `post_type`-valued Targeting
 * rule from WordPress rather than from a list of ours, because a custom post
 * type's label is whatever its author registered. The two WordPress always has
 * are enough to prove the shape.
 */
if (!function_exists('get_post_types')) {
    /**
     * @param array<string, mixed> $args
     * @return array<string, object|string>
     */
    function get_post_types(array $args = [], string $output = 'names'): array
    {
        unset($args);

        if ($output !== 'objects') {
            return ['post' => 'post', 'page' => 'page'];
        }

        return [
            'post' => (object) ['labels' => (object) ['singular_name' => 'Post']],
            'page' => (object) ['labels' => (object) ['singular_name' => 'Page']],
        ];
    }
}

/*
 * `wp_unslash`, because WordPress adds slashes to every superglobal on load
 * and {@see \WConvert\Rest\BeaconController} strips them off `REMOTE_ADDR`
 * before hashing it — an address carrying one would hash into a different
 * rate-limit bucket than the same address without.
 */
if (!function_exists('wp_unslash')) {
    /**
     * @param mixed $value
     * @return mixed
     */
    function wp_unslash($value)
    {
        return is_string($value) ? stripslashes($value) : $value;
    }
}

/*
 * The beacon's half of the REST request, and only that half.
 *
 * The route end to end — the router, the permission callback, dispatch, and a
 * real row in a real table — stays `bin/verify-stats.php`'s, because a
 * `WP_REST_Request` faithful enough to prove THAT is a WordPress install with
 * extra steps. What this exists for is the one claim that cannot be observed
 * from outside a request at all: **a [[Suspended]] Optin emits NO ROWS**, not
 * zero-valued ones (ADR 0027). Counting zeroes against a live denominator is
 * invisible unless something asserts it, and a counter cannot be recomputed
 * afterwards (ADR 0019).
 *
 * The constructor and the methods take WordPress's own signatures rather
 * than convenient ones, because `bin/verify-stats.php` builds a REAL request
 * with the same calls and PHPStan analyses both files: a stub that took a
 * shape of its own would report the verifier as broken.
 */
if (!class_exists('WP_REST_Request')) {
    class WP_REST_Request
    {
        /** @var array<string, string> */
        private array $headers = [];

        private string $body = '';

        /** @var array<string, mixed> */
        private array $params = [];

        /** @param array<string, mixed> $attributes */
        public function __construct(
            private string $method = '',
            private string $route = '',
            private array $attributes = []
        ) {
        }

        /** @return array<string, mixed> */
        public function get_file_params(): array { return []; }

        public function get_method(): string
        {
            return $this->method;
        }

        public function get_route(): string
        {
            return $this->route;
        }

        /** @return array<string, mixed> */
        public function get_attributes(): array
        {
            return $this->attributes;
        }

        public function set_header(string $name, string $value): void
        {
            $this->headers[strtolower($name)] = $value;
        }

        public function get_header(string $name): ?string
        {
            return $this->headers[strtolower($name)] ?? null;
        }

        public function set_body(string $body): void
        {
            $this->body = $body;
        }

        public function get_body(): string
        {
            return $this->body;
        }

        /**
         * WordPress decodes the body on demand and returns null where it is
         * not JSON, which is the case the beacon's own parser has to survive.
         *
         * @return array<string, mixed>|null
         */
        public function get_json_params(): ?array
        {
            $decoded = json_decode($this->body, true);

            return is_array($decoded) ? $decoded : null;
        }

        /** @param mixed $value */
        public function set_param(string $name, $value): void
        {
            $this->params[$name] = $value;
        }

        /** @return mixed */
        public function get_param(string $name)
        {
            return $this->params[$name] ?? null;
        }

        /**
         * Everything the request carried, whichever way it arrived.
         *
         * WordPress merges defaults, the URL, the query string, the body and
         * the JSON body into one map; this merges the two halves a unit test
         * can produce, in WordPress's own precedence — a JSON body wins over a
         * `set_param()`, because JSON is later in that order.
         *
         * It is here rather than only in the beacon's half because the
         * site-wide allowance route reads it: `get_json_params()` is null for
         * a form-encoded POST, and a null read as "an empty allowance" would
         * answer 200 while quietly turning a merchant's site-wide cap off.
         *
         * @return array<string, mixed>
         */
        public function get_params(): array
        {
            return array_merge($this->params, $this->get_json_params() ?? []);
        }
    }
}

/*
|--------------------------------------------------------------------------
| WooCommerce, as thinly as WConvert touches it
|--------------------------------------------------------------------------
| Two functions and one class, which is the entire surface
| `WConvert\Pro\Module\CartRecovery\CartCookie` reaches for. It is stubbed HERE rather
| than required from the test that needs it, so the suite keeps one mechanism
| for "a function the units under test call" — the same place `wpdb` and
| `WP_REST_Request` live.
|
| **`WooCommerce` itself is deliberately NOT declared.** That class is what
| `WConvert\Support\WpSitePresence` asks `class_exists()` about, and declaring
| it here would make every test run report a site with a store — turning the
| one question ADR 0026's whole distinction rests on into a constant. The cart
| is reached through `WC()`, which is what the writer actually calls.
*/
$GLOBALS['wconvertTestCookies'] = [];

/**
 * The cart, holding only the two numbers WConvert ever reads of it.
 *
 * The numbers come from globals rather than from a constructor, because
 * WooCommerce's own `WC_Cart` takes no constructor arguments — and a stub that
 * invented some would be describing an API the product does not have, which is
 * the one thing a stub must never do.
 */
if (!class_exists('WC_Cart')) {
    class WC_Cart
    {
        public function get_cart_contents_count(): int
        {
            return (int) ($GLOBALS['wconvertTestCartCount'] ?? 0);
        }

        /** @return float */
        public function get_total(string $context = 'view')
        {
            return (float) ($GLOBALS['wconvertTestCartTotal'] ?? 0.0);
        }
    }
}

/**
 * WooCommerce's own container accessor, holding whichever cart a test set.
 *
 * `null` is a real answer and the default one: a request that never loaded a
 * cart — an admin screen, a cron run — is the case the writer must survive
 * without clearing a live shopper's cookie.
 */
if (!function_exists('WC')) {
    function WC(): object
    {
        return new class ($GLOBALS['wconvertTestCart'] ?? null) {
            public function __construct(public readonly ?WC_Cart $cart)
            {
            }
        };
    }
}

/**
 * Recorded rather than performed, on the same footing as the script queue: a
 * `Set-Cookie` header is the one thing this writer produces, and PHPUnit has
 * already sent output by the time a test runs.
 */
if (!function_exists('wc_setcookie')) {
    function wc_setcookie(string $name, string $value, int $expire = 0, bool $secure = false, bool $httponly = false): void
    {
        $GLOBALS['wconvertTestCookies'][] = [
            'name' => $name,
            'value' => $value,
            'expire' => $expire,
            'secure' => $secure,
            'httponly' => $httponly,
        ];
    }
}

if (!function_exists('is_ssl')) {
    function is_ssl(): bool
    {
        return false;
    }
}

defined('YEAR_IN_SECONDS') || define('YEAR_IN_SECONDS', 31536000);

// Pack paths are uploads-local. Standalone tests never use the live site's files.
if (!function_exists('wp_upload_dir')) {
    /** @return array{basedir: string, baseurl: string, error: false} */
    function wp_upload_dir(?string $time = null, bool $create_dir = true, bool $refresh_cache = false): array
    {
        return ['basedir' => sys_get_temp_dir() . '/wconvert-unit-no-installed-packs', 'baseurl' => 'https://example.com/uploads', 'error' => false];
    }
}

/** WordPress site metadata used by the shared admin frame. */
function get_bloginfo(string $show = '', string $filter = 'raw'): string
{
    return match ($show) {
        'name' => $GLOBALS['wconvertTestSiteName'] ?? 'Example site',
        'version' => $GLOBALS['wconvertTestWordPressVersion'] ?? '7.1',
        default => '',
    };
}

function wp_specialchars_decode(string $text, int $quote_style = ENT_NOQUOTES): string
{
    return html_entity_decode($text, $quote_style, 'UTF-8');
}

if (!function_exists('wp_salt')) {
    function wp_salt(string $scheme = 'auth'): string { return 'wconvert-test-secret-' . $scheme; }
}

if (!function_exists('as_has_scheduled_action')) {
    /** @param array<mixed> $args */
    function as_has_scheduled_action(string $hook, array $args = [], string $group = ''): bool { return false; }
}

if (!function_exists('rest_url')) {
    function rest_url(string $path = ''): string { return 'https://example.test/wp-json/' . ltrim($path, '/'); }
}

if (!function_exists('do_shortcode')) {
    function do_shortcode(string $content, bool $ignoreHtml = false): string
    {
        return $content;
    }
}

if (!function_exists('wp_kses_allowed_html')) {
    /**
     * A small 'post' set: the tags the content-region tests write. Real
     * attribute rules (data-* as a global attribute) are proven on a real
     * WordPress by bin/verify-content-region.php, not by this stub.
     *
     * @return array<string, array<string, bool>>
     */
    function wp_kses_allowed_html(string $context = ''): array
    {
        $global = ['class' => true, 'id' => true, 'style' => true, 'data-*' => true];
        return ['div' => $global, 'p' => $global, 'strong' => $global, 'a' => $global + ['href' => true]];
    }
}

if (!function_exists('wp_kses')) {
    /**
     * Drops every tag the allowed set does not name, and the body of
     * `<script>` and `<style>`. Attributes pass through untouched; see
     * wp_kses_allowed_html() above for where they are checked for real.
     *
     * @param array<string, array<string, bool>> $allowed
     */
    function wp_kses(string $content, array $allowed): string
    {
        $content = (string) preg_replace('~<(script|style)\b[^>]*>.*?</\1\s*>~is', '', $content);
        return (string) preg_replace_callback(
            '~</?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>~',
            static fn (array $tag): string => isset($allowed[strtolower($tag[1])]) ? $tag[0] : '',
            $content
        );
    }
}

/*
|--------------------------------------------------------------------------
| The licence's WordPress surface (ADR 0143)
|--------------------------------------------------------------------------
| Pro's licence code is the one place in either plugin that talks to the
| options table and the site transients directly rather than through
| `OptionStore`: the SDK it wraps calls `get_option()` itself. So the table is
| in memory here, and **writing an option fires the same three events
| WordPress fires** (`add_option_`, `update_option_`, `delete_option_`), so code
| that reacts to a licence changing can be tested against the real sequence.
|
| `plugin_basename()` is computed exactly the way WordPress computes it for a
| plugin in its own directory: the last two path segments.
|
| @var array<string, mixed> $wconvertTestOptionTable
| @var array<string, mixed> $wconvertTestSiteTransients
*/
$GLOBALS['wconvertTestOptionTable'] = [];
$GLOBALS['wconvertTestSiteTransients'] = [];

/*
|--------------------------------------------------------------------------
| An options table that refuses a write, the way a real one can (#424)
|--------------------------------------------------------------------------
| On a utf8mb3 `wp_options`, `wpdb::process_fields()` strips every 4-byte
| character from the serialised value, sees it changed, and returns false
| WITHOUT sending a query. `update_option()` then returns false and nothing is
| stored. Set `wconvertTestOptionCharset` to `'utf8mb3'` to get that: any write
| whose serialised value holds a 4-byte UTF-8 sequence is refused.
|
| `wconvertTestRefusedOptions` refuses every write to the names it lists,
| whatever the value, for a test about what happens AFTER a refusal.
|
| Both are cleared by `wconvertTestOptionsAccept()`.
|
| @var string $wconvertTestOptionCharset
| @var list<string> $wconvertTestRefusedOptions
*/
$GLOBALS['wconvertTestOptionCharset'] = 'utf8mb4';
$GLOBALS['wconvertTestRefusedOptions'] = [];

/** @param mixed $value */
function wconvertTestOptionRefused(string $name, $value): bool
{
    if (in_array($name, $GLOBALS['wconvertTestRefusedOptions'], true)) {
        return true;
    }

    $serialised = is_scalar($value) ? (string) $value : serialize($value);

    return $GLOBALS['wconvertTestOptionCharset'] === 'utf8mb3' && preg_match('/[\xF0-\xF7]/', $serialised) === 1;
}

function wconvertTestOptionsAccept(): void
{
    $GLOBALS['wconvertTestOptionCharset'] = 'utf8mb4';
    $GLOBALS['wconvertTestRefusedOptions'] = [];
}

// Pro's version, which the licence reports beside what the store offers.
defined('WCONVERT_PRO_VERSION') || define('WCONVERT_PRO_VERSION', '1.4.2');
$GLOBALS['wconvertTestMultisite'] = false;

if (!function_exists('plugin_basename')) {
    function plugin_basename(string $file): string
    {
        return basename(dirname($file)) . '/' . basename($file);
    }
}

if (!function_exists('remove_action')) {
    function remove_action(string $hook, callable $callback, int $priority = 10): bool
    {
        $before = count($GLOBALS['wconvertTestActions'][$hook] ?? []);

        $GLOBALS['wconvertTestActions'][$hook] = array_values(array_filter(
            $GLOBALS['wconvertTestActions'][$hook] ?? [],
            static fn (array $registered): bool => !($registered['priority'] === $priority && $registered['callback'] == $callback)
        ));

        return count($GLOBALS['wconvertTestActions'][$hook]) < $before;
    }
}

if (!function_exists('get_option')) {
    /**
     * @param mixed $default
     * @return mixed
     */
    function get_option(string $name, $default = false)
    {
        return array_key_exists($name, $GLOBALS['wconvertTestOptionTable']) ? $GLOBALS['wconvertTestOptionTable'][$name] : $default;
    }
}

if (!function_exists('add_option')) {
    /** @param mixed $value */
    function add_option(string $name, $value = '', string $deprecated = '', bool|string|null $autoload = null): bool
    {
        if (array_key_exists($name, $GLOBALS['wconvertTestOptionTable']) || wconvertTestOptionRefused($name, $value)) {
            return false;
        }

        $GLOBALS['wconvertTestOptionTable'][$name] = $value;
        do_action('add_option_' . $name, $name, $value);

        return true;
    }
}

if (!function_exists('update_option')) {
    /** @param mixed $value */
    function update_option(string $name, $value, bool|string|null $autoload = null): bool
    {
        if (!array_key_exists($name, $GLOBALS['wconvertTestOptionTable'])) {
            return add_option($name, $value, '', $autoload);
        }

        $old = $GLOBALS['wconvertTestOptionTable'][$name];

        if ($old === $value || wconvertTestOptionRefused($name, $value)) {
            return false;
        }

        $GLOBALS['wconvertTestOptionTable'][$name] = $value;
        do_action('update_option_' . $name, $old, $value, $name);

        return true;
    }
}

if (!function_exists('delete_option')) {
    function delete_option(string $name): bool
    {
        if (!array_key_exists($name, $GLOBALS['wconvertTestOptionTable'])) {
            return false;
        }

        unset($GLOBALS['wconvertTestOptionTable'][$name]);
        do_action('delete_option_' . $name, $name);

        return true;
    }
}

/*
 * The occasion lease (`WConvert\Discovery\OccasionStore`) takes a token and
 * compares it serialised, and the occasion routes create each campaign through
 * `rest_do_request()`. The server is whatever the test installs in
 * `$GLOBALS['wconvertTestRestServer']`: a callable taking the request and
 * returning what the route returned, which is converted to a response the way
 * WordPress converts a `WP_Error` — `{code, message, data}` at its status.
 */
if (!function_exists('wp_generate_uuid4')) {
    function wp_generate_uuid4(): string
    {
        return bin2hex(random_bytes(16));
    }
}

if (!function_exists('maybe_serialize')) {
    /** @param mixed $data */
    function maybe_serialize($data): mixed
    {
        return is_array($data) || is_object($data) ? serialize($data) : $data;
    }
}

if (!function_exists('rest_do_request')) {
    function rest_do_request(WP_REST_Request $request): WP_REST_Response
    {
        $server = $GLOBALS['wconvertTestRestServer'] ?? null;
        if (!is_callable($server)) {
            throw new LogicException('A test called rest_do_request() without installing a server.');
        }
        $result = $server($request);
        if ($result instanceof WP_Error) {
            return new WP_REST_Response(['code' => $result->get_error_code(), 'message' => $result->get_error_message(), 'data' => $result->get_error_data()], (int) ($result->get_error_data()['status'] ?? 500));
        }
        return $result;
    }
}

if (!function_exists('get_site_transient')) {
    /** @return mixed */
    function get_site_transient(string $name)
    {
        return $GLOBALS['wconvertTestSiteTransients'][$name] ?? false;
    }
}

if (!function_exists('set_site_transient')) {
    /** @param mixed $value */
    function set_site_transient(string $name, $value, int $expiration = 0): bool
    {
        $GLOBALS['wconvertTestSiteTransients'][$name] = $value;

        return true;
    }
}

if (!function_exists('delete_site_transient')) {
    function delete_site_transient(string $name): bool
    {
        $existed = array_key_exists($name, $GLOBALS['wconvertTestSiteTransients']);
        unset($GLOBALS['wconvertTestSiteTransients'][$name]);

        return $existed;
    }
}

if (!function_exists('is_multisite')) {
    function is_multisite(): bool
    {
        return (bool) $GLOBALS['wconvertTestMultisite'];
    }
}

/*
|--------------------------------------------------------------------------
| The HTTP API, answered in-process
|--------------------------------------------------------------------------
| No unit test reaches the network. A request goes through `pre_http_request`
| first, exactly as WordPress offers it, so a test (or `FakesNexus`) answers by
| hooking the filter; failing that, `$GLOBALS['wconvertHttpReply']` answers;
| failing both, it is the transport error WordPress returns when the network
| is down. Responses are WordPress's own shape, so the code under test reads
| them through the same `wp_remote_retrieve_*` calls it makes in production.
*/
if (!function_exists('wp_remote_request')) {
    /**
     * @param array<string, mixed> $args
     * @return array<string, mixed>|WP_Error
     */
    function wp_remote_request(string $url, array $args = [])
    {
        $preempt = apply_filters('pre_http_request', false, $args, $url);

        if ($preempt !== false) {
            return $preempt;
        }

        if (isset($GLOBALS['wconvertHttpReply'])) {
            return ($GLOBALS['wconvertHttpReply'])($url, $args);
        }

        return new WP_Error('http_request_failed', 'No network in unit tests: ' . $url);
    }
}

if (!function_exists('wp_remote_get')) {
    /**
     * @param array<string, mixed> $args
     * @return array<string, mixed>|WP_Error
     */
    function wp_remote_get(string $url, array $args = [])
    {
        return wp_remote_request($url, ['method' => 'GET'] + $args);
    }
}

if (!function_exists('wp_remote_post')) {
    /**
     * @param array<string, mixed> $args
     * @return array<string, mixed>|WP_Error
     */
    function wp_remote_post(string $url, array $args = [])
    {
        return wp_remote_request($url, ['method' => 'POST'] + $args);
    }
}

if (!function_exists('is_wp_error')) {
    function is_wp_error(mixed $thing): bool
    {
        return $thing instanceof WP_Error;
    }
}

if (!function_exists('wp_remote_retrieve_response_code')) {
    /** @param array<string, mixed>|WP_Error $response */
    function wp_remote_retrieve_response_code($response): int|string
    {
        return is_array($response) ? ($response['response']['code'] ?? '') : '';
    }
}

if (!function_exists('wp_remote_retrieve_body')) {
    /** @param array<string, mixed>|WP_Error $response */
    function wp_remote_retrieve_body($response): string
    {
        return is_array($response) ? (string) ($response['body'] ?? '') : '';
    }
}

if (!function_exists('wp_remote_retrieve_header')) {
    /**
     * @param array<string, mixed>|WP_Error $response
     * @return string|array<string>
     */
    function wp_remote_retrieve_header($response, string $header)
    {
        if (!is_array($response)) {
            return '';
        }

        $headers = array_change_key_case((array) ($response['headers'] ?? []));

        return $headers[strtolower($header)] ?? '';
    }
}

/**
 * `wp_die()` ends the request in WordPress. Here it throws, so a test can
 * assert both that it was reached and what it said.
 */
final class WConvertTestDied extends RuntimeException
{
}

if (!function_exists('wp_die')) {
    /**
     * @param string|WP_Error $message
     * @param array<string, mixed> $args
     */
    function wp_die($message = '', string $title = '', array $args = []): never
    {
        throw new WConvertTestDied(is_string($message) ? $message : $message->get_error_message());
    }
}

/*
 * A network, as thinly as Pro's uninstaller walks one: each site has its own
 * option table, and switching swaps it in.
 *
 * @var array<int, array<string, mixed>> $wconvertTestBlogTables
 */
$GLOBALS['wconvertTestBlogId'] = 1;
$GLOBALS['wconvertTestBlogTables'] = [];
$GLOBALS['wconvertTestBlogStack'] = [];

if (!function_exists('get_current_blog_id')) {
    function get_current_blog_id(): int
    {
        return (int) $GLOBALS['wconvertTestBlogId'];
    }
}

if (!function_exists('get_sites')) {
    /**
     * @param array<string, mixed> $args
     * @return list<int>
     */
    function get_sites(array $args = []): array
    {
        $ids = array_values(array_unique(array_map('intval', [...array_keys($GLOBALS['wconvertTestBlogTables']), $GLOBALS['wconvertTestBlogId']])));
        sort($ids);

        return $ids;
    }
}

if (!function_exists('switch_to_blog')) {
    function switch_to_blog(int $blogId): bool
    {
        $GLOBALS['wconvertTestBlogStack'][] = (int) $GLOBALS['wconvertTestBlogId'];
        $GLOBALS['wconvertTestBlogTables'][(int) $GLOBALS['wconvertTestBlogId']] = $GLOBALS['wconvertTestOptionTable'];
        $GLOBALS['wconvertTestBlogId'] = $blogId;
        $GLOBALS['wconvertTestOptionTable'] = $GLOBALS['wconvertTestBlogTables'][$blogId] ?? [];

        return true;
    }
}

if (!function_exists('restore_current_blog')) {
    function restore_current_blog(): bool
    {
        $previous = array_pop($GLOBALS['wconvertTestBlogStack']);

        if ($previous === null) {
            return false;
        }

        $GLOBALS['wconvertTestBlogTables'][(int) $GLOBALS['wconvertTestBlogId']] = $GLOBALS['wconvertTestOptionTable'];
        $GLOBALS['wconvertTestBlogId'] = $previous;
        $GLOBALS['wconvertTestOptionTable'] = $GLOBALS['wconvertTestBlogTables'][$previous] ?? [];

        return true;
    }
}

/** Network-wide options, which the SDK reads on a network for a network key. */
$GLOBALS['wconvertTestSiteOptions'] = [];

if (!function_exists('get_site_option')) {
    /**
     * @param mixed $default
     * @return mixed
     */
    function get_site_option(string $name, $default = false)
    {
        return $GLOBALS['wconvertTestSiteOptions'][$name] ?? $default;
    }
}

if (!function_exists('update_site_option')) {
    /** @param mixed $value */
    function update_site_option(string $name, $value): bool
    {
        $GLOBALS['wconvertTestSiteOptions'][$name] = $value;

        return true;
    }
}

if (!function_exists('delete_site_option')) {
    function delete_site_option(string $name): bool
    {
        $existed = array_key_exists($name, $GLOBALS['wconvertTestSiteOptions']);
        unset($GLOBALS['wconvertTestSiteOptions'][$name]);

        return $existed;
    }
}

if (!function_exists('is_plugin_active_for_network')) {
    function is_plugin_active_for_network(string $plugin): bool
    {
        return false;
    }
}

if (!function_exists('get_main_site_id')) {
    function get_main_site_id(): int
    {
        return 1;
    }
}

/** The SDK records which administrator started an account sign-in. */
if (!function_exists('get_current_user_id')) {
    function get_current_user_id(): int
    {
        return (int) ($GLOBALS['wconvertTestUserId'] ?? 1);
    }
}

/** WordPress's update screen, as far as the License page links into it. */
if (!function_exists('self_admin_url')) {
    function self_admin_url(string $path = ''): string
    {
        return admin_url($path);
    }
}

if (!function_exists('wp_nonce_url')) {
    function wp_nonce_url(string $url, string $action = '-1', string $name = '_wpnonce'): string
    {
        return $url . (str_contains($url, '?') ? '&' : '?') . $name . '=' . wp_create_nonce($action);
    }
}

$GLOBALS['wconvertTestFileMods'] = true;

if (!function_exists('wp_is_file_mod_allowed')) {
    function wp_is_file_mod_allowed(string $context): bool
    {
        return (bool) $GLOBALS['wconvertTestFileMods'];
    }
}

if (!function_exists('wp_update_plugins')) {
    /** @param array<string, mixed> $extra */
    function wp_update_plugins(array $extra = []): void
    {
        $GLOBALS['wconvertTestPluginUpdateChecks'] = ($GLOBALS['wconvertTestPluginUpdateChecks'] ?? 0) + 1;
    }
}

/*
 * Transients, OFF unless a test turns them on.
 *
 * WordPress never promises a transient survives — an object cache may drop it
 * at once — and free's tests are written against that: `MappingFields` caches
 * a provider's fields only where `get_transient()` exists, and the suite runs
 * as the site whose cache kept nothing. The licence SDK keeps its sign-in
 * state in one, so `FakesNexus` switches the table on (an array) and back off
 * (null) around each test that signs in.
 *
 * @var array<string, mixed>|null $wconvertTestTransients
 */
$GLOBALS['wconvertTestTransients'] = null;

if (!function_exists('get_transient')) {
    /** @return mixed */
    function get_transient(string $name)
    {
        return is_array($GLOBALS['wconvertTestTransients']) ? ($GLOBALS['wconvertTestTransients'][$name] ?? false) : false;
    }
}

if (!function_exists('set_transient')) {
    /** @param mixed $value */
    function set_transient(string $name, $value, int $expiration = 0): bool
    {
        if (!is_array($GLOBALS['wconvertTestTransients'])) {
            return false;
        }

        $GLOBALS['wconvertTestTransients'][$name] = $value;

        return true;
    }
}

if (!function_exists('delete_transient')) {
    function delete_transient(string $name): bool
    {
        if (!is_array($GLOBALS['wconvertTestTransients']) || !array_key_exists($name, $GLOBALS['wconvertTestTransients'])) {
            return false;
        }

        unset($GLOBALS['wconvertTestTransients'][$name]);

        return true;
    }
}

/** The current user's options, keyed by name — `admin_color` picks the menu icon's fill. */
$GLOBALS['wconvertTestUserOptions'] = [];

if (!function_exists('get_user_option')) {
    function get_user_option(string $option, int $user = 0): mixed
    {
        return $GLOBALS['wconvertTestUserOptions'][$option] ?? false;
    }
}

/** WordPress's submenu, recorded: the licence adds WConvert → License. */
$GLOBALS['wconvertTestSubmenu'] = [];

if (!function_exists('add_submenu_page')) {
    function add_submenu_page(string $parent, string $pageTitle, string $menuTitle, string $capability, string $slug, ?callable $callback = null, ?int $position = null): string
    {
        $GLOBALS['wconvertTestSubmenu'][$parent][] = [$menuTitle, $capability, $slug];

        return $parent . '_page_' . $slug;
    }
}

if (!function_exists('wp_date')) {
    function wp_date(string $format, ?int $timestamp = null, mixed $timezone = null): string
    {
        return gmdate($format, $timestamp ?? time());
    }
}

$GLOBALS['wconvertTestNetworkAdmin'] = false;

if (!function_exists('is_network_admin')) {
    function is_network_admin(): bool
    {
        return (bool) $GLOBALS['wconvertTestNetworkAdmin'];
    }
}

if (!function_exists('is_rtl')) {
    function is_rtl(): bool
    {
        return (bool) ($GLOBALS['wconvertTestRtl'] ?? false);
    }
}

// The Abilities API (WordPress 6.9), recording what was registered so a test
// can read it back. `Abilities::hooks()` is handed its own `function_exists`
// to stand in for WordPress 6.8, which has neither function.
if (!function_exists('wp_register_ability_category')) {
    /** @param array<string, mixed> $args */
    function wp_register_ability_category(string $slug, array $args): void
    {
        $GLOBALS['wconvertTestAbilityCategories'][$slug] = $args;
    }
}

if (!function_exists('wp_register_ability')) {
    /** @param array<string, mixed> $args */
    function wp_register_ability(string $name, array $args): void
    {
        $GLOBALS['wconvertTestAbilities'][$name] = $args;
    }
}

if (!function_exists('remove_accents')) {
    function remove_accents(string $text, string $locale = ''): string
    {
        return $text;
    }
}

// Safe HTTP uses the same intercepted transport in units; WordPress supplies
// actual SSRF protection in the native integration rehearsal.
if (!function_exists('wp_safe_remote_request')) {
    /** @param array<string, mixed> $args
     * @return array<string, mixed>|WP_Error */
    function wp_safe_remote_request(string $url, array $args = []) { return wp_remote_request($url, $args); }
}
if (!function_exists('wp_safe_remote_get')) {
    /** @param array<string, mixed> $args
     * @return array<string, mixed>|WP_Error */
    function wp_safe_remote_get(string $url, array $args = []) { return wp_safe_remote_request($url, ['method' => 'GET'] + $args); }
}

// User meta, recorded per user: the getting-started checklist's hidden flag (ADR 0176).
$GLOBALS['wconvertTestUserMeta'] = [];

if (!function_exists('get_user_meta')) {
    /** @return mixed */
    function get_user_meta(int $userId, string $key = '', bool $single = false)
    {
        $value = $GLOBALS['wconvertTestUserMeta'][$userId][$key] ?? null;

        return $single ? ($value ?? '') : ($value === null ? [] : [$value]);
    }
}

if (!function_exists('update_user_meta')) {
    /** @param mixed $value */
    function update_user_meta(int $userId, string $key, $value): bool
    {
        $GLOBALS['wconvertTestUserMeta'][$userId][$key] = $value;

        return true;
    }
}

if (!function_exists('wp_doing_ajax')) {
    function wp_doing_ajax(): bool
    {
        return (bool) ($GLOBALS['wconvertTestDoingAjax'] ?? false);
    }
}

if (!function_exists('is_email')) {
    function is_email(string $email): string|false
    {
        return filter_var($email, FILTER_VALIDATE_EMAIL) === false ? false : $email;
    }
}
