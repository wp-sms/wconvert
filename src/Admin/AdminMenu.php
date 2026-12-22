<?php

namespace WConvert\Admin;

use WConvert\Assets\ViteHelper;
use WConvert\Frontend\DraftPreview;
use WConvert\Frontend\InspectorEnqueue;
use WConvert\Playbook\OfferLinks;
use WConvert\Support\Availability;
use WConvert\Support\ProPresence;
use WConvert\Support\TierManifest;
use WConvert\Support\WpProPresence;
use WConvert\Template\DesignBudget;

defined('ABSPATH') || exit;

/**
 * The WConvert admin screen.
 *
 * One top-level menu page holding one mount node. Everything the merchant sees
 * is React, rendered from the Vite build; PHP's whole job here is to reserve
 * the page and put the bundle on it.
 *
 * Its submenu is WConvert → Campaigns, Analytics, Leads, Settings and Help
 * (Pro adds License after Help). All five are this one page: Campaigns is its
 * slug, and the others are URLs to it at their hash route (`#analytics`,
 * `#leads`, `#settings`, `#help`) — ADR 0176.
 *
 * @since 0.1.0
 */
final class AdminMenu
{
    /**
     * The [[Module]] directory A/B testing ships in.
     *
     * Free names it because free is what renders the `locked` card for it, on
     * the same footing as every `tier:` value in the rule manifest and on every
     * [[Goal]] — free's PHP can only mark a capability absent for a tier it can
     * name (ADR 0005, ADR 0015). Which tier that is stays `tiers.json`'s to
     * say.
     */
    private const VARIANT_MODULE = 'ab-testing';

    public const SLUG = 'wconvert';

    /** The Help page, as this one admin page with a hash. */
    public const HELP_HREF = 'admin.php?page=' . self::SLUG . '#help';

    /** The in-app Pro showcase page, as this one admin page with a hash (ADR 0194). */
    public const PRO_HREF = 'admin.php?page=' . self::SLUG . '#pro';

    /**
     * The screen, or one of its hash routes (`nav.ts`), relative to wp-admin.
     * The one place PHP spells the slug and a section together (ADR 0176).
     */
    public static function href(string $route = ''): string
    {
        return 'admin.php?page=' . self::SLUG . ($route === '' ? '' : '#' . $route);
    }

    /**
     * The handle the admin bundle is registered under.
     *
     * **Public because [[Pro]] replaces this bundle by dequeuing it**
     * (ADR 0014, extended to the admin): Pro ships free's screens plus its own,
     * composed in Pro's entry where the bundler can see them, and swaps the
     * script in PHP before a byte of HTML exists. A handle spelled twice is two
     * strings that agree by habit, and the day this one is renamed the swap
     * would silently stop happening and the page would carry two React apps.
     */
    public const SCRIPT_HANDLE = 'wconvert-admin';

    /**
     * The wconvert.io mark as one monochrome path (ADR 0130): the tile with the
     * W knocked out by `evenodd`, then the dot. The paths are
     * `resources/admin/src/assets/branding/wconvert-mark.svg`; the fill is
     * {@see self::menuIcon()}'s to choose.
     */
    private const MENU_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        . '<path fill="%s" fill-rule="evenodd" d="'
        . 'M12 8h32c0 6.627 5.373 12 12 12v32c0 5.523-4.477 10-10 10H12C6.477 62 2 57.523 2 52V18C2 12.477 6.477 8 12 8Z'
        . 'M12 24h8l-.2 16L29 24h7l-.4 16L44 24h8L38 49h-8l.5-16L21 49h-8L12 24Z'
        . 'M49 8a7 7 0 1 0 14 0a7 7 0 1 0-14 0Z"/></svg>';

    /**
     * When this runs on `admin_enqueue_scripts`.
     *
     * A named constant for the reason {@see \WConvert\Frontend\LoaderEnqueue::PRIORITY}
     * is one: Pro replaces this bundle on the same hook, later, and "later" has
     * to be a fact the two plugins share rather than two numbers. It must not
     * depend on load order — WordPress loads active plugins in the order its own
     * option lists them, so a swap that worked because `wconvert-pro` happened
     * to be read after `wconvert` would work by accident.
     *
     * 10 is `add_action`'s own default, which is what this hook ran at before
     * it was written down. Naming it changes nothing about when it fires.
     */
    public const PRIORITY = 10;

    /** WordPress's own icon grey: its fallback when even the default scheme is missing. */
    private const ICON_GREY = '#a7aaad';

    private string $screenId = '';

    /**
     * The first-conversion read behind the review card (ADR 0191). Static
     * because {@see self::settings()} is, and set by the provider: where
     * nothing supplied it, such as a unit test, the card stays off.
     *
     * @var (\Closure(): ?string)|null
     */
    private static ?\Closure $firstConversion = null;

    /**
     * Lifetime headline conversions behind the dismissible Pro milestone card
     * (ADR 0194). Null when no milestones provider was supplied (unit tests).
     *
     * @var (\Closure(): int)|null
     */
    private static ?\Closure $totalConversions = null;

    /**
     * @param (\Closure(): \WConvert\Milestone\Milestones)|null $milestones
     */
    public function __construct(
        private readonly AdminNotices $notices,
        ?\Closure $milestones = null,
    ) {
        if ($milestones !== null) {
            self::$firstConversion = static fn (): ?string => $milestones()->firstConversion();
            self::$totalConversions = static fn (): int => $milestones()->totalConversions();
        }
    }

    public function hooks(): void
    {
        add_action('admin_menu', [$this, 'registerMenu']);
        // After `register_admin_color_schemes`, which WordPress runs on admin_init at 1.
        add_action('admin_init', [$this, 'paintMenuIcon'], 20);
        add_action('admin_enqueue_scripts', [$this, 'enqueueAssets'], self::PRIORITY);
        // After any replacement at PRIORITY + 10 has had a chance to dequeue
        // free's handle, attach free's chunk catalogues and settings only when
        // free's bundle is actually staying on the screen.
        add_action('admin_enqueue_scripts', [$this, 'finalizeAssets'], self::PRIORITY + 20);
    }

    public function registerMenu(): void
    {
        $screenId = add_menu_page(
            __('WConvert', 'wconvert'),
            __('WConvert', 'wconvert'),
            \WConvert\Rest\Routes::manageCapability(),
            self::SLUG,
            [$this, 'renderScreen'],
            self::menuIcon(),
            26
        );

        // false when the current user lacks the capability, in which case there
        // is no screen to match against and nothing to enqueue.
        $this->screenId = is_string($screenId) ? $screenId : '';

        // The one place this suffix is learned, and both things that scope by
        // screen read it from here: the bundle enqueue below, and the notice
        // suppression that empties `admin_notices` on WConvert's screens and
        // nowhere else (ADR 0035).
        $this->notices->owns($this->screenId);

        $this->registerSubmenu();
    }

    /**
     * The menu icon, drawn in the colour WordPress will paint it (#422) — or
     * WordPress's grey until the schemes exist; {@see self::paintMenuIcon()}.
     *
     * `svg-painter` rewrites the fill to the user's admin colour scheme, but only
     * once the page has loaded; until then the browser paints the fill the icon
     * came with. Drawing it in the scheme's own icon colour, read from where
     * `wp_color_scheme_settings()` reads it, makes the repaint a no-op — so
     * there is no flash on any scheme. A fixed colour could not do that:
     * WordPress 7 made `modern` (`#f3f1f1`) the default, 6.9's `fresh` is
     * `#a7aaad`, and other schemes differ again.
     *
     * @phpstan-impure
     */
    public static function menuIcon(): string
    {
        $schemes = $GLOBALS['_wp_admin_css_colors'] ?? [];
        $schemes = is_array($schemes) ? $schemes : [];
        $chosen = get_user_option('admin_color');
        // WordPress's own fallback for an unset or unregistered scheme, which 7.0 moved.
        $default = version_compare((string) ($GLOBALS['wp_version'] ?? '0'), '7.0-alpha', '>=') ? 'modern' : 'fresh';
        $scheme = is_string($chosen) && isset($schemes[$chosen]) ? $schemes[$chosen] : ($schemes[$default] ?? null);
        $colours = is_object($scheme) ? ($scheme->icon_colors ?? null) : null;
        $base = is_array($colours) ? ($colours['base'] ?? null) : null;
        // A plugin registers schemes too; only a hex colour goes into the markup.
        $fill = is_string($base) && preg_match('/^#[0-9a-f]{3,8}$/i', $base) === 1 ? $base : self::ICON_GREY;

        return 'data:image/svg+xml;base64,' . base64_encode(sprintf(self::MENU_ICON, $fill));
    }

    /**
     * Repaints the menu entry in the user's scheme colour. `admin_menu` runs
     * before `admin_init`, where WordPress registers the schemes, so
     * {@see self::registerMenu()} can only draw the fallback grey; the menu is
     * printed after both.
     */
    public function paintMenuIcon(): void
    {
        if (!isset($GLOBALS['menu']) || !is_array($GLOBALS['menu'])) {
            return;
        }

        // A `$menu` entry is a tuple: 2 is the slug, 6 the icon (`add_menu_page()`).
        foreach ($GLOBALS['menu'] as $at => $item) {
            if (is_array($item) && ($item[2] ?? null) === self::SLUG) {
                $GLOBALS['menu'][$at][6] = self::menuIcon();
            }
        }
    }

    /**
     * WConvert → Campaigns, Analytics, Leads, Settings, Help.
     *
     * The first entry repeats the top level's slug, which is how WordPress
     * renames the submenu's automatic first item: without it the list would
     * open on a second "WConvert". The others are URLs to the same screen's
     * hash routes (`nav.ts`), so WordPress links them as written and a new
     * user finds every section from the sidebar too (ADR 0176). All five are
     * one page, so which is `current` is decided in the browser from the hash
     * (`shell/menuHighlight.ts`).
     */
    public function registerSubmenu(): void
    {
        $manage = \WConvert\Rest\Routes::manageCapability();
        add_submenu_page(self::SLUG, __('Campaigns', 'wconvert'), __('Campaigns', 'wconvert'), $manage, self::SLUG);
        add_submenu_page(self::SLUG, __('Analytics', 'wconvert'), __('Analytics', 'wconvert'), $manage, self::href('analytics'));
        add_submenu_page(self::SLUG, __('Leads', 'wconvert'), __('Leads', 'wconvert'), $manage, self::href('leads'));
        add_submenu_page(self::SLUG, __('Settings', 'wconvert'), __('Settings', 'wconvert'), \WConvert\Rest\Routes::ADMIN_CAPABILITY, self::href('settings'));
        add_submenu_page(self::SLUG, __('Help', 'wconvert'), __('Help', 'wconvert'), $manage, self::HELP_HREF);

        $pro = new WpProPresence();

        if (ProHints::shown($pro)) {
            $tiers = TierManifest::load()->forTheAdmin();
            $product = $tiers['pro']['product_name'] ?? 'WConvert Pro';
            $tier = $tiers['pro']['name'] ?? 'Pro';
            $inactive = ProHints::proInstalledInactive($pro);
            $label = $inactive
                ? sprintf(/* translators: %s: the paid tier's name, e.g. “Pro”. */ __('Activate %s', 'wconvert'), $tier)
                : $product;

            add_submenu_page(
                self::SLUG,
                $label,
                $label,
                $inactive ? 'activate_plugins' : 'install_plugins',
                $inactive ? 'plugins.php' : self::PRO_HREF
            );
        }
    }

    /**
     * The plugin's own notices, then the mount node.
     *
     * **No `.wrap`.** That class is what insets a WordPress screen and draws
     * WordPress's heading rhythm around it, and this page is WConvert's
     * (ADR 0035) — the frame, the type and the spacing are the admin bundle's,
     * over tokens the plugin owns.
     *
     * The notices come first and come from PHP, because
     * {@see AdminNotices::renderOwned()} is the only path that can report a
     * missing admin bundle: that failure leaves no React to render a message
     * with. It runs after `admin_notices` was emptied on this screen, which is
     * the whole reason it exists.
     */
    public function renderScreen(): void
    {
        $this->notices->render();

        echo '<div id="wconvert-admin"></div>';
    }

    /**
     * Enqueue the admin bundle on the WConvert screen only.
     *
     * Matching on the hook suffix add_menu_page() returned rather than on a
     * hand-built string: the suffix is what admin_enqueue_scripts is passed,
     * and building it here would be a second spelling of the same fact.
     */
    public function enqueueAssets(string $hookSuffix): void
    {
        if ($this->screenId === '' || $hookSuffix !== $this->screenId) {
            return;
        }

        ViteHelper::enqueueAdmin(self::SCRIPT_HANDLE, $this->notices, false);

        // **WordPress's own media picker, for the builder's image slot.** An
        // `image`'s `src` was a text box asking a merchant to type a URL for a
        // file they had already uploaded — and `MerchantsOwn` carries that
        // value across a design switch precisely because it is theirs to set.
        //
        // It is WordPress's script, on one screen, and the admin bundle has no
        // byte gate — its size is printed at every build rather than enforced
        // (ADR 0038) — so this is reportable rather than a budget decision. The
        // editor degrades to the URL field where it is absent, so nothing here
        // is load-bearing for setting an image.
        wp_enqueue_media();

        /*
         * ====================================================================
         * THE THEME'S OWN FACES, SO THE FONT PICKER DRAWS ITS ROWS IN THEM.
         * ====================================================================
         * The picker offers the families this SITE declares and sets each row
         * in the face it names — which is the whole value of the control, and
         * which needs the `@font-face` rules to be on this page. Core prints
         * them on the front end; wp-admin gets them only where something asks.
         *
         * Core's own, since 6.4, and so on every WordPress this plugin
         * supports (6.8 and up). **Nothing is fetched and no face is declared
         * here**: this prints the site's, or nothing
         * (`docs/adr/0055-the-font-list-is-the-sites.md`).
         */
        add_action('admin_print_styles', 'wp_print_font_faces');
        add_action('admin_print_styles', [\WConvert\Template\BundledFonts::class, 'printAdminFaces'], 30);
    }

    /**
     * Attach free's lazy chunk catalogues and inline settings once it is known
     * that free's handle was not replaced by another bundle.
     */
    public function finalizeAssets(string $hookSuffix): void
    {
        if ($this->screenId === '' || $hookSuffix !== $this->screenId || !wp_script_is(self::SCRIPT_HANDLE, 'enqueued')) {
            return;
        }

        ViteHelper::inlineAdminChunkTranslations(self::SCRIPT_HANDLE);

        // `wp_add_inline_script()` rather than `wp_localize_script()`, and the
        // difference is not stylistic: `localize` casts every value to a
        // STRING, so `true` arrives in the browser as `"1"` and `false` as
        // `""`. A boolean that reads as `"1"` is worse than one that reads as
        // `true` and worse than one that is absent — the screen tests it and
        // is quietly wrong, which is how the dev export shipped invisible on
        // an install that had `WP_DEBUG` on. `wp_json_encode()` keeps the type
        // the setting actually has.
        wp_add_inline_script(
            self::SCRIPT_HANDLE,
            'window.wconvertAdmin = ' . wp_json_encode(self::settings(), JSON_HEX_TAG | JSON_HEX_AMP) . ';',
            'before'
        );
    }

    /**
     * What the screen is handed before its bundle runs.
     *
     * ========================================================================
     * PUBLIC BECAUSE PRO REPLACES THE SCRIPT AND WOULD OTHERWISE LOSE THESE.
     * ========================================================================
     * `wp_add_inline_script()` attaches to a HANDLE, and Pro deregisters this
     * one (ADR 0014) — so the inline script above goes with it, and a Pro
     * install would boot the admin with no `window.wconvertAdmin` at all: no
     * export URL, no policy link, no inspector door. Every one of those fails
     * as a missing feature rather than as an error, which is the shape that
     * ships.
     *
     * So the settings are a value both sides can ask for rather than a
     * statement made once at the moment of enqueue. Pro attaches the SAME
     * values to its own handle ({@see \WConvert\Pro\Admin\ProAdminEnqueue}),
     * which is the one direction the split allows — Pro reaches into free.
     *
     * Static, because none of it is a fact about this menu instance: every
     * value is read from WordPress or from a free constant at the moment the
     * screen is enqueued.
     *
     * @return array<string, mixed>
     */
    public static function settings(): array
    {
        $manifest = TierManifest::load();
        $pro = new WpProPresence();
        $checklistHidden = (new \WConvert\Onboarding\ChecklistDismissal())->hidden(get_current_user_id());
        $reviewAsk = self::reviewAsk();

        return [
            // The CSV download is a navigation to `admin-post.php`, so the
            // screen needs the nonced URL rather than a REST path —
            // `apiFetch` would read the file into memory and then have to turn
            // it back into a download.
            'exportUrl' => LeadExport::url(),
            // The renderer's own words, so a preview speaks the merchant's
            // language as the published page does (`page-labels.ts`).
            'pageLabels' => (object) \WConvert\Frontend\PageLabels::differing(),
            'installedTier' => $pro->installedTier()->value,
            'canAdminister' => \WConvert\Rest\Routes::canAdminister(),
            'hasWooCommerce' => class_exists('WooCommerce'),
            'teamAccessEnabled' => \WConvert\Rest\Routes::shopManagerAccessEnabled(),
            // The contextual Pro hints, and whether they say "Activate it" (ADR 0147).
            'proHints' => ProHints::shown($pro),
            'proInstalledInactive' => ProHints::proInstalledInactive($pro),
            // Whether any campaign was ever published (ADR 0176's `first_publish`
            // milestone). Until one is, the editor's header leads through the
            // Display rules and Destinations tabs before Review (ADR 0178).
            'firstPublished' => function_exists('get_option') && (new \WConvert\Milestone\MilestoneStore(new \WConvert\Storage\WpOptionStore()))->firstPublish() !== null,
            // Registered by Pro's journeys module, never inferred from a tier:
            // the builder offers questions, results and paths only where the
            // code that draws them is on disk (ADR 0116).
            'commerce' => \WConvert\Template\CommerceSupport::active(),
            'journeys' => \WConvert\Template\JourneySupport::active(),
            // Template packs appear only once a catalog service is configured.
            // Guarded like PhoneCountry::siteDefault(): a suite without
            // WordPress reads the settings too.
            'catalogConfigured' => function_exists('get_option') && \WConvert\Template\Catalog\TemplateCatalog::configured(new \WConvert\Storage\WpOptionStore()),
            // **Authoring is the settings panel plus a DEV-ONLY export**
            // (ADR 0010). Gated on `WP_DEBUG` rather than on a capability:
            // everyone who reached this screen already has `manage_options`,
            // so it is not a permission question — it is that a merchant has
            // no use for the library entry behind their popup, and a control
            // they cannot act on is one they learn to ignore.
            'dev' => defined('WP_DEBUG') && WP_DEBUG,
            // **The consent link the admin draws, resolved here** (#77).
            // `PolicyLink::into()` runs on the published payload and on the
            // capture path, and neither is a path the admin reads — so every
            // preview, every gallery card and the creation flow's last step
            // rendered the fine print as "See our." while the front end
            // rendered it correctly, under a field labelled "leave empty for
            // your privacy policy".
            //
            // It travels as the site's URL rather than as a resolved tree, and
            // that is the whole of why it is here: the builder PATCHes the
            // config it was handed straight back, so an href resolved into a
            // config on the way out is an href stored on the way back —
            // frozen at publish, which is exactly what ADR 0032 refuses. The
            // admin resolves it at the render instead (`builder/policy.ts`).
            'policyUrl' => (string) get_privacy_policy_url(),
            // **Where the eligibility inspector opens.** The merchant does not
            // describe a URL — they visit one, because a `RequestContext`
            // cannot be built from a URL and must not be faked (ADR 0048). So
            // the list offers a door, and the door needs somewhere to start.
            //
            // The home URL rather than the parameter appended to it: the
            // dialog takes whichever page the merchant is asking about, and
            // this is only what its field is prefilled with. And it comes from
            // `home_url()` rather than from `location.origin`, so a
            // subdirectory install lands on the site rather than on the domain
            // root — which is the same `/blog/pricing` confusion half the real
            // Targeting tickets are about.
            'homeUrl' => (string) home_url('/'),
            // Where a "Shop now" button starts when the form switch adds one (ADR 0163).
            'offerLink' => OfferLinks::onThisSite(),
            // Shown in Help beside What's new; WCONVERT_VERSION is a public fact (constants.php).
            'version' => WCONVERT_VERSION,
            'siteName' => wp_specialchars_decode((string) get_bloginfo('name'), ENT_QUOTES),
            'phoneDefaultCountry' => \WConvert\Optin\PhoneCountry::effectiveDefault(),
            'inspectParam' => InspectorEnqueue::PARAM,
            'previewParam' => DraftPreview::PARAM,
            // WordPress owns site-wide layout. WConvert only names the native
            // editor this theme actually exposes, and only when the current
            // user may edit that layout. A classic theme with no registered
            // widget areas has nowhere useful for widgets.php to lead.
            'placementEditor' => self::placementEditor(),
            'timezone' => wp_timezone_string(),
            // **What one design may cost, so the builder can draw a meter.**
            // The same constant `LibraryLintTest` caps a shipped design at, sent
            // over rather than written a second time in TypeScript — a meter
            // measured against its own copy of the number is a meter that stays
            // green on the day the cap moves. Same reason `inspectParam` is
            // here, one line up.
            'designBudget' => DesignBudget::PER_DESIGN,
            // **What to call each paid tier**, read from `tiers.json` rather
            // than written into five components as the literal "Pro", so
            // renaming the product is an edit to that file rather than five
            // strings and a release.
            'tiers' => $manifest->forTheAdmin(),
            // **Whether this install can run an A/B test**, resolved on the
            // server so no surface recombines two facts in an order of its own
            // (ADR 0026).
            //
            // ================================================================
            // THE TIER IS READ OUT OF `tiers.json`, NOT WRITTEN DOWN HERE.
            // ================================================================
            // A/B testing is a MODULE — `pro/modules/ab-testing/` — so the
            // question *"which tier supplies it"* already has an answer in the
            // one file the build is checked against. Naming {@see Tier::Pro}
            // here instead would be a second declaration of the same fact.
            //
            // It never renders `unavailable`: nothing about the SITE makes a
            // test impossible, so this is `ready` or `locked` and the `locked`
            // card names {@see self::VARIANT_MODULE}'s tier.
            'variants' => self::whetherTestsCanRun($manifest, $pro),
            // The getting-started checklist's one stored fact (ADR 0176).
            'checklistHidden' => $checklistHidden,
            // Which look of the review card to show, or null (ADR 0191).
            'reviewAsk' => $reviewAsk,
            // Dismissible Pro milestone card on active Free installs (ADR 0194).
            'proMilestone' => self::proMilestone($pro, $checklistHidden, $reviewAsk),
        ];
    }

    /**
     * Dismissible Pro milestone card on active Free installs (ADR 0194).
     * Never scans stats unless the checklist is hidden, the review card is not
     * showing, Pro hints are enabled, and the user has not dismissed it.
     *
     * @return array{conversions: int}|null
     */
    private static function proMilestone(ProPresence $pro, bool $checklistHidden, ?string $reviewAsk): ?array
    {
        $read = self::$totalConversions;

        if ($read === null || !\WConvert\Rest\Routes::canManage()) {
            return null;
        }

        return (new \WConvert\Onboarding\ProMilestoneCard())->state(
            get_current_user_id(),
            $pro,
            static fn (): int => \WConvert\Onboarding\ProMilestoneCard::cachedTotalConversions($read),
            $checklistHidden,
            $reviewAsk
        );
    }

    /**
     * The stats scan runs only for someone who has never answered, and its
     * answer is cached ({@see \WConvert\Onboarding\ReviewAsk::firstConversion()}).
     *
     * @return 'first'|'last'|null
     */
    private static function reviewAsk(): ?string
    {
        $read = self::$firstConversion;

        if ($read === null || !\WConvert\Rest\Routes::canManage()) {
            return null;
        }

        return (new \WConvert\Onboarding\ReviewAsk())->state(
            get_current_user_id(),
            static fn (): ?string => \WConvert\Onboarding\ReviewAsk::firstConversion($read),
            time()
        );
    }

    /**
     * The native WordPress surface that can place a block site-wide.
     *
     * @return array{type: 'site_editor'|'widgets', url: string}|null
     */
    private static function placementEditor(): ?array
    {
        if (!current_user_can('edit_theme_options')) {
            return null;
        }

        if (function_exists('wp_is_block_theme') && wp_is_block_theme()) {
            return ['type' => 'site_editor', 'url' => admin_url('site-editor.php')];
        }

        global $wp_registered_sidebars;

        if (is_array($wp_registered_sidebars) && $wp_registered_sidebars !== []) {
            return ['type' => 'widgets', 'url' => admin_url('widgets.php')];
        }

        return null;
    }

    /**
     * Whether a merchant on this install may start an A/B test, and what to
     * call the tier if not.
     *
     * **The absence of the routes is the actual enforcement** (ADR 0015): they
     * live in the `ab-testing` module's own PHP, so a build without the module
     * registers none of them and there is nothing to guard. This is what stops
     * the merchant meeting a control that will be refused, which is a separate
     * obligation and the one ADR 0042 names — *"never offer what will be
     * refused; mark it before the click, with the reason."*
     *
     * @return array{availability: string, tier: string|null}
     */
    private static function whetherTestsCanRun(TierManifest $manifest, ProPresence $pro): array
    {
        $tier = $manifest->tierThatShips(self::VARIANT_MODULE);

        return [
            // `true` for the site half, always. A test needs no store, no MailPoet
            // and no other plugin — so `unavailable` is unreachable here, and
            // `Availability::of()` is still what answers rather than a boolean
            // this file recombines (ADR 0026).
            'availability' => Availability::of(true, $tier !== null && $tier->isSuppliedBy($pro))->value,
            'tier' => $tier?->value,
        ];
    }
}
