/**
 * What `AdminMenu` puts on the page beside the bundle.
 *
 * One module rather than a `declare global` beside each reader: a global
 * interface merged from several files stops being readable in any of them, and
 * this one is read by two screens that share nothing else — the lead log wants
 * the CSV URL, the builder wants the dev flag.
 *
 * **It arrives as JSON rather than through `wp_localize_script()`**, which
 * casts every value to a STRING: `true` would reach here as `"1"` and `false`
 * as `""`, so a screen testing the flag would be quietly wrong rather than
 * loudly broken. That is how the dev-only export shipped invisible on exactly
 * the installs it exists for.
 */

export interface AdminSettings {
  readonly phoneDefaultCountry?: string;
  readonly installedTier?: 'free' | 'pro';
  /** True for WordPress Administrators; false for opted-in Shop Managers (marketing-only access). */
  readonly canAdminister?: boolean;
  /** Whether WooCommerce is active on this site. */
  readonly hasWooCommerce?: boolean;
  /** Whether Shop Manager team access is currently enabled (kept revocable even if WooCommerce is later deactivated). */
  readonly teamAccessEnabled?: boolean;
  /**
   * The contextual Pro hints show (ADR 0147): a free install, a user who can
   * install plugins, and `wconvert_show_pro_hints` not turned off. Absent reads as no.
   */
  readonly proHints?: boolean;
  /** Pro's plugin is installed but not active: hints say "Activate it" and lead to Plugins. */
  readonly proInstalledInactive?: boolean;
  /** A campaign was ever published on this site: ADR 0176's `first_publish` milestone (ADR 0178). */
  readonly firstPublished?: boolean;
  /**
   * Whether Pro registered question journeys on this install — its provider
   * does so when the `journeys` module shipped — `JourneySupport::active()`, read on the server (ADR 0116).
   *
   * A capability, not a tier: the builder offers questions, results, screen
   * conditions and flexible paths only when the module that runs them is on
   * disk, and nothing on a free install mentions them at all.
   */
  readonly journeys?: boolean;
  readonly commerce?: boolean;
  /** A template catalog service is configured. Without one, Template packs stay hidden. */
  readonly catalogConfigured?: boolean;
  /** WordPress site timezone, including fixed-offset zones. */
  readonly timezone?: string;
  /** The nonced `admin-post.php` URL for the CSV export. */
  readonly exportUrl: string;
  /** `PageLabels::differing()`: the renderer's own words, by position, for previews. */
  readonly pageLabels?: Readonly<Record<number, string>>;
  /**
   * `WP_DEBUG`. The builder's library-entry export is the only thing that
   * reads it — authoring is the settings panel plus a **dev-only** export
   * (ADR 0010).
   */
  readonly dev?: boolean;
  /**
   * `get_privacy_policy_url()`, or absent where the site has none configured.
   *
   * **The admin has to resolve the consent link itself** (#77). `PolicyLink`
   * runs on the published payload and on the capture path, and neither is a
   * path the admin reads — so every preview, every gallery card and the
   * creation flow's last step rendered the fine print as *"See our."* while the
   * front end rendered it correctly.
   *
   * It is a value beside the bundle rather than a route because it is one
   * site-wide string that cannot change while the page is open, and because it
   * must reach the RENDER rather than the config: an href resolved into
   * something the builder saves back is an href frozen at publish, which is the
   * thing ADR 0032 exists to prevent. See `builder/policy.ts`.
   */
  readonly policyUrl?: string;
  /**
   * `home_url('/')` — where the eligibility inspector's dialog starts.
   *
   * The merchant does not describe a page to the inspector, they open one: a
   * `RequestContext` cannot honestly be built from a URL (ADR 0048), so the
   * dialog's only job is to feed `window.location`.
   *
   * It comes from WordPress rather than from `location.origin` because a
   * subdirectory install has to land on the SITE rather than on the domain
   * root — `/blog/pricing` against `/pricing` is what half the real Targeting
   * confusion is about.
   */
  readonly homeUrl?: string;
  /** The shop page, or the home page without WooCommerce: where an added "Shop now" button starts (ADR 0163). */
  readonly offerLink?: { readonly href: string; readonly place: 'shop' | 'home' };
  /** The free plugin's version, for Help. */
  readonly version?: string;
  /** Plain-text WordPress site title for workspace identity. */
  readonly siteName?: string;
  /**
   * The query parameter that turns the inspector on, spelled in PHP.
   *
   * `InspectorEnqueue::PARAM` is the one place it is decided, and it travels
   * here rather than being written a second time in TypeScript — a renamed
   * parameter would otherwise leave this screen linking to a page that
   * renders no panel, silently.
   */
  readonly inspectParam?: string;
  /** `DraftPreview::PARAM`, for `inspectParam`'s reason. */
  readonly previewParam?: string;
  /** Native WordPress layout editor available to this user and active theme. */
  readonly placementEditor?: {
    readonly type: 'site_editor' | 'widgets';
    readonly url: string;
  } | null;
  /**
   * What one design's snapshot may cost, gzipped — `DesignBudget::PER_DESIGN`.
   *
   * The builder draws a meter against it while a merchant spends bytes on
   * scoped styling, and the same constant caps a shipped design in
   * `LibraryLintTest`. It travels for the reason `inspectParam` does: a number
   * written a second time here is a meter that stays green on the day the cap
   * moves.
   */
  readonly designBudget?: number;
  /**
   * What to call the paid tier, keyed by slug — `pro`.
   *
   * ==========================================================================
   * THE WORD ON AN UPSELL IS DATA, NOT A LITERAL IN FIVE COMPONENTS.
   * ==========================================================================
   * Free's admin renders the `locked` state for every member this install does
   * not have, and the word on that badge used to be `__('Pro')` written out in
   * the goal screen, the gallery, two rule surfaces and the starting points.
   *
   * It is read from `tiers.json` instead, so renaming the product is an edit
   * to that file rather than five strings and a release.
   *
   * `name` is the badge — short, sits in a chip. `product_name` is the thing on
   * the invoice, and it is what a sentence names: *"Available with %s."*
   *
   * **Not translatable, and that is the trade.** `make-pot` cannot see a JSON
   * string, which is why every other piece of merchant-facing copy lives in PHP
   * (ADR 0013). A tier's name is a product name, so it is the one string that
   * should not be translated; the sentence around it still is.
   */
  readonly tiers?: Readonly<Record<string, { readonly name: string; readonly product_name: string; readonly destinations?: readonly string[] }>>;
  /**
   * Whether this install can run an A/B test, and which tier supplies it.
   *
   * ==========================================================================
   * ONE FACT ABOUT THE INSTALL, RESOLVED ON THE SERVER.
   * ==========================================================================
   * It is `ready` or `locked` and **never `unavailable`** — a test needs no
   * store, no MailPoet and nothing else the site would have to supply, so the one
   * state that is not buyable from us is unreachable here (ADR 0026).
   *
   * It sits beside the bundle rather than on the list route because it is a
   * fact about the SCREEN and not about a row: every Optin on an install
   * answers it the same way, and a fact identical for every item in a group
   * belongs to the group (ADR 0039, as ADR 0048 extended it).
   *
   * **The real enforcement is that the routes do not exist**: they are
   * registered by the `ab-testing` module's own PHP, so a build without the
   * module answers 404 rather than refusing (ADR 0015). This is what stops the
   * merchant meeting a control that will be refused, which is the separate
   * obligation ADR 0042 names.
   *
   * `tier` is the slug to name in the upsell — read through `tierName()`, so
   * that renaming the tier is a `tiers.json` edit rather than a string in a
   * component.
   */
  readonly variants?: {
    readonly availability: 'ready' | 'locked' | 'unavailable';
    readonly tier: string | null;
  };
  /** This user put the getting-started checklist away, with × or by finishing it (ADR 0176). */
  readonly checklistHidden?: boolean;
  /** Which look of the review card to show this user, or null (ADR 0191). */
  readonly reviewAsk?: 'first' | 'last' | null;
  /** Dismissible Pro milestone card on active Free installs, or null (ADR 0194). */
  readonly proMilestone?: { readonly conversions: number } | null;
  /**
   * The header's plan badge as a link, when another bundle supplies one: where
   * it goes, words other than the plan's name, whether it is a prompt, and a
   * dot with its reason. Absent, the badge is a plain label.
   */
  readonly planBadge?: PlanBadgeData;
}

export interface PlanBadgeData {
  readonly href: string;
  readonly label: string | null;
  readonly prompt: boolean;
  readonly tone: 'amber' | 'red' | null;
  readonly reason: string | null;
  /** Where the link goes, for a pointer and a screen reader, when there is no reason to show. */
  readonly hint?: string;
}

declare global {
  interface Window {
    wconvertAdmin?: AdminSettings;
  }
}

/**
 * Absent is a real answer, not an error: the screen changed and the localised
 * object was left behind, or a test rendered a component without one. Every
 * reader has to survive it, so none of them gets a throw.
 */
export const adminSettings = (): AdminSettings | undefined => window.wconvertAdmin;

/** True for WordPress Administrators; defaults true when unset (e.g., isolated unit tests). */
export const canAdminister = (): boolean => adminSettings()?.canAdminister !== false;

/** Whether WooCommerce is active on this site. Absent reads as no. */
export const hasWooCommerce = (): boolean => adminSettings()?.hasWooCommerce === true;

/** Whether Team access should be shown: WooCommerce is active, or the grant is currently enabled and must remain revocable. */
export const showTeamAccess = (): boolean => hasWooCommerce() || adminSettings()?.teamAccessEnabled === true;

/**
 * Whether this install can author question journeys. Absent reads as no — the
 * failure a free build must take is to offer less, never to offer a control
 * the server will refuse (ADR 0116).
 */
export const journeysSupported = (): boolean => adminSettings()?.journeys === true;
/** Whether Template packs have a catalog to read. Absent reads as no. */
export const catalogConfigured = (): boolean => adminSettings()?.catalogConfigured === true;

export const commerceSupported = (): boolean => window.wconvertAdmin?.commerce === true;
/** Whether any module that puts a product in a campaign is active (ADR 0127). */
export const productModuleActive = (): boolean => journeysSupported() || commerceSupported();
