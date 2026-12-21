# Changelog

All notable changes to WConvert are written here, newest first. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/).

Free and Pro carry their own version numbers (`free-vX.Y.Z` and `pro-vX.Y.Z`
tags). Each entry says which one it belongs to when it is not both.

The user-facing summary for WordPress.org stays in `readme.txt`; this file is
the full record for the team.

## [Unreleased]

## [Free 1.4.0 / Pro 1.3.0] - 2026-12-21

### Added

- **Pre-publish confidence (`WC-021`, #528):**
  - Dismissible, non-blocking reminders in **Review & publish** for empty coupon codes and untouched library sample coupon codes or brand names, with direct jump-to-slot links.
  - Compact **"Changes since live"** summary listing modified sections (template/format, headline, form fields, look & colors, placement, display rules, destinations) before republishing edits to an already-live campaign.
- **Visual confidence in A/B Experiments & Gutenberg (`WC-018`, #528):**
  - Lightweight preview summary card (Published/Draft status pill, goal label, headline, captured fields, CTA) inside the Gutenberg **WConvert campaign** inline block without bundling the Builder or Renderer into the post editor.
  - Pro: live visual arm thumbnails (reading `published_config` snapshots via `snapshot=published` on `/optins/previews`, including paused and retired historical arms) and concise difference cues (*Original design* vs *Differs in: …*) on A/B Experiment comparison cards.
- **Occasions rollups & discovery (`WC-005`, `WC-017`, #528):**
  - Pro: Occasions now display separate outcome rollups by compatible act (Submissions, Clicks, Quiz matches, Basket additions) with visible conversion rates, full table parity (clickable thumbnail/name opening Details, exact Occasion-window Result links, `Details` in row menus), and an outline **Plan an occasion** button on zero-occasion Pro sites.
- **Leads purpose views & spam cleanup (`WC-013`, #527):**
  - Added purpose tabs (Signups, Enquiries, All) in Leads, separated quick spam deletion (`DELETE /leads/spam`) from full GDPR personal-data erasure, clarified page-scoped grouped counts, and fixed RTL lead table presentation.

### Changed

- **Settings IA & Free/Pro truth (`WC-010`, `WC-016`, #526):**
  - Reorganized Settings with a dedicated **Site & access** group (Online template library, Google Fonts, Shop Manager access, AI agents) and ensured Free vs Pro capabilities and descriptions stay accurate across Settings, Help, and Campaigns.
  - Removed misleading Pro padlocks from free local WordPress plugin provider tiles (`WC-003`, #525).
- **Core builder, rules & destinations journeys (`WC-007`–`WC-009`, `WC-011`, `WC-014`, `WC-015`, #527):**
  - Streamlined mobile Builder chrome from 8 stacked rows to 3 clean rows; clarified Brand name vs campaign Name, Look/token controls, and Goal/Unpublish flows.
  - Made Display rules `Custom…` non-mutating until explicitly saved, wired **Save draft & leave** with URL sync, and improved rule preview clarity.
  - Guided first-campaign setup flow and Getting Started checklist step 2; clearer Destinations local-vs-external toggle and Sending issues recovery order.
- **Analytics separation (`WC-004`, #525):**
  - Separated Quiz completions from Offer clicks in Analytics rollups and summaries so incompatible actions are never combined.
- **Frontend architecture, runtime & CSS diet (#515, #516, #517):**
  - Pro: cut 4.1 kB gzip (–33.6%) of duplicate renderer CSS from `journeys.js` with new `check-journeys` and `check-content-lock` bundle budgets, and filtered Pro's `i18n-chunks.json` manifest to cut `load_script_textdomain()` calls by 63%.
  - Replaced polling timers in `time-on-page`, `inactivity`, `scroll-depth`, and `usePicker` with single-threshold/midnight scheduling; consolidated `OptinBuilder` state into a pure `draftReducer`, added shared `useCopy` / `useLoadable` hooks, and moved domain wrappers out of `components/ui/`.
- Pro: raised `WCONVERT_MIN_CORE` from `1.3.0` to `1.4.0`.

### Fixed

- **Accessibility & mobile 360px (`WC-001`, `WC-006`, `WC-012`, `WC-019`, `WC-020`, `WC-022`, #525, #526):**
  - Restored high-contrast keyboard focus rings on outline buttons, added SPA top-route heading focus management, enforced WCAG 2.2 AA 24×24px minimum target sizes, and fixed 360px phone KPI overlap, bell badge, and date picker layout.
  - Suppressed unwanted auto-focus outline on visitor popups on mouse/touch open (`[tabindex="-1"]:focus:not(:focus-visible)`), and polished the on-site Eligibility Inspector bar.
- **Safe `display_rules` recovery (`WC-002`, #525):**
  - Guarded malformed `display_rules` payloads in the Builder with safe fallback and recovery instead of crashing the Rules tab.
- **QA & runtime fixes (#515, #524):**
  - Fixed empty-state Getting Started dead end after `first_publish` (#518), centered fixed-width Pro floating bars in LTR/RTL (#519), improved field contrast on dark/tinted templates (#520), switched four-sided RTL `pad` mirroring to CSS `:dir(rtl)` including fullscreen surfaces (#521), aligned `project-workboard` split input/button (#522), and stabilized `content-lock-ux` Playwright contracts (#523).
  - Fixed global beacon listener leaks, cart watcher callback deduplication, trusted CDN bridge origin validation, privacy erasure stale-response races, and obfuscated URL scheme rejection in `TemplateVocabulary::href()`.

## [Free 1.3.1 / Pro 1.2.1] - 2026-12-18

### Changed

- Admin performance & build pipeline (#455, #456, #457, #458):
  - Enabled CSS code-splitting (`editor.css`, `gallery.css`, `Dashboard.css` load on demand; eager CSS `-45% gz`, builder chunk `-40 kB gz`).
  - Added build-time `i18n-chunks.json` manifest so `ViteHelper` skips `load_script_textdomain()` on chunks with no gettext strings (falling back to `glob()` when absent).
  - Lazy-loaded rarely-opened editor dialogs and split `GoalScreen` out of the editor chunk; cached static site-vocabulary reads (`listGoals`, `getRules`, `listTemplates`) with write invalidation; optimized `OptinBuilder` runtime rendering.
  - Upgraded frontend build & test toolchain to Vite 8 (Rolldown), Vitest 5, TypeScript 6, `@wordpress/eslint-plugin` 30, and `eslint-plugin-react-hooks` 7.
- Pro: upgraded `veronalabs/wp-premium-sdk` from `1.0.0-beta.11` to `1.0.0-beta.13` (#513):
  - Auto-renewing subscriptions are no longer reported as `expiring_soon`.
  - Expired renewal coupons are dropped once their own `expires_at` passes.
  - `account/licenses` sends `product_slug`, failed/successful license and account replies forward/store Nexus `support_url`, and 11 more Nexus codes are named on `LicenseErrorCode`.
- Dependencies & CI (#512, #513): cleared `CVE-2026-135803` (`symfony/filesystem` `6.4.50`), high npm advisories in `@wp-playground/cli` (`3.1.71`) and `tools/template-server` (`wrangler` `4.176.0`, `miniflare` `5.20261216.0`), upgraded PHPStan to `2.4.0` / WordPress stubs to `7.2.0` / Playwright to `1.66.1`, and sped up PR & release workflows with parallel builds and sharded Vitest.

### Fixed

- Core REST routing, RBAC & lifecycle (#507):
  - Normalized leading slashes in `Routes::requestedRestRoute()` for plain-permalink `/batch/` requests and matched WordPress Abilities (`/wp-abilities/*`) and MCP (`/wconvert/mcp`, `/mcp/*`) routes so all 14 AI Agent Abilities work through `InternalRest`.
  - Restricted `POST /wconvert/v1/template-catalog/consent` to administrators (`canAdminister`), allowed read-only `GET /wconvert/v1/analytics-integration` for Shop Managers (`canManage`), and guarded administrator-only admin controls.
  - Hardened missing-autoloader startup in `wconvert.php` and Pro's `BootGuard::installedCore()`.
  - Pro: hooked `PluginUpdater` and `UpdateGate` on `/wconvert/v1/license/*` REST requests so **Check now** populates `update_plugins` and license mutations flush the update cache; made `pro/uninstall.php` clean up non-license Pro data across every Multisite blog.
- Leads, privacy & destinations (#508):
  - Searched both legacy `answers` and compact `capture.submissions.*.values` (`name` / `message`) in `LeadQuery::searchClause()` on MySQL and SQLite, and switched `LIKE` wildcard escaping to portable `ESCAPE '!'`.
  - Fixed privacy disclosures/exports and Free/Pro destination adapter & UI issues.
- Frontend loader, display rules, inspector & Pro display types (#509):
  - Waited for `DOMContentLoaded` in `boot.ts` when loader scripts are relocated to `<head>`.
  - Added tri-state `known()` checks for `time_of_day` and WooCommerce cart rules so unknown/invalid rules fail shut cleanly instead of triggering negated rules.
  - Hardened inspector and Pro floating bar / slide-in / fullscreen / reopen behavior.
- Builder, A/B testing, journeys & template transfer (#510):
  - Re-parented retired arms on `OptinRepository::declareWinner()` to prevent arm-letter collisions across multi-round A/B tests, and preserved `anchors` in `PublishedProjection` so existing inline/content-lock embeds keep mounting promoted winners.
  - Fixed 14 additional defects across graph journeys, Look token color previews, draft preservation on failed saves, leap-year Feb 29 occasion schedule copies, and multi-round design import link rewrites.
- Analytics, commerce, checklist & validation (#511):
  - Pro: replaced HPOS-only `meta_query` in `RevenueReport` with `meta_key` + `meta_compare => 'EXISTS'`, eliminating `wc_doing_it_wrong` on HPOS and Legacy CPT stores.
  - Respected `countsNothing` for *Show a message* goals across Analytics charts, totals and CSV exports; treated single-day custom ranges equal to today as Today; preferred published campaigns over drafts in the getting-started checklist; accepted IDN/punycode TLDs (`xn--...`) and dot-formatted phone search queries.

## [Free 1.3.0 / Pro 1.2.0] - 2026-12-16

### Added

- Admin notification email destination, FluentCRM destination (with clearer locked tiles for integrations requiring another plugin), optional destination outage alert emails, opt-in WooCommerce Shop Manager access, and the public `wconvert:cta` browser event.
- Pro: WooCommerce Block Theme inline placement support.

### Changed

- ~33% smaller admin bundle, lazy REST controller loading, batched delivery history reads, 35–55% smaller lead storage, automatic expired transient and 90-day screen stats cleanup, and proxy-safe rate limiting.
- Live inline form validation, improved mobile modal scrolling, Copy/Email/Call actions in Lead details, sortable Analytics table, remembered List/Gallery view, and `Cmd/Ctrl+S` editor saving.
- Compatibility with WordPress 7.2 and PHP 8.6.

### Fixed

- Enquiry messages and choice labels saved reliably; popups suppressed inside Elementor, Divi, Bricks, Beaver Builder, Oxygen, Breakdance and Customizer previews; editor stays pinned beside tall WordPress sidebars.
- Pro: on PHP older than 8.1, WConvert Pro now shows a notice and stays paused
  instead of crashing the whole site with a parse error, as free already does.
- Pro: deleting WConvert Pro on PHP older than 8.1 now works instead of
  stopping with a parse error. It removes Pro's tracking settings and scheduled
  jobs, and keeps the license on the site because its seat cannot be released
  there.
- Pro: on WordPress 7.2, the content lock block no longer logs a deprecation
  warning in the editor for how it adds its first paragraph.
- PHP 8.6 no longer raises a deprecation notice for the REST namespace
  constant. `Routes::NAMESPACE` keeps its name, so published Pro versions keep
  working.

## [Free 1.2.0 / Pro 1.1.1] - 2026-11-21

### Added

- One-time wordpress.org review card after the site's first conversion.

### Changed

- Minimum supported WordPress version raised to 6.9.

### Fixed

- Campaigns containing emoji now publish reliably on `utf8mb3` databases, and the editor reports live-update failures instead of saying "It's live."
- Fixed Display rules URL path input clipping, menu icon black flash on load, and unformatted `%1$d past-due actions` text on the Plugins screen.

## [Free 1.1.0 / Pro 1.1.0] - 2026-11-09

### Added

- Persian admin translations, plus French and German for designs, setups and popup words.

### Changed

- Clearer Analytics report titles, plainer numbers and daily chart, shorter admin copy with contextual tips, shared admin controls/states, and per-section admin code-splitting.

## [Free 1.0.0 / Pro 1.0.0] - 2026-10-30

### Added

- First public release: popups and inline forms created goal-first, 57
  designs built in and more than 150 in the online library, design import and
  export, a lead log with consent records and CSV export, analytics by goal
  with monthly targets, and a MailPoet integration.
- Pro: a License page (WConvert → License, and the header's plan badge) to
  activate by signing in to your account or with a key, see your sites and free
  one, swap or remove the key, and see whether updates and support are on. A
  licence never changes what Pro does: every problem state says Pro features keep
  working. Updates are offered only while the licence covers this site, and
  deleting Pro frees its site. A key in `WCONVERT_LICENSE_KEY` (optionally with
  `WCONVERT_LICENSE_CONTACT`) shows the site's owner only whether updates are on
  and who manages the licence. Pro refuses network activation, as free does.
- Pro: the Plugins screen shows a License link and one line when the licence
  needs something; Site Health gains a WConvert Pro license section.
- Free: "Already bought Pro?" links to the account's downloads, beside Explore Pro
  and under More with Pro.
- Pro: the signed webhook destination (ADR 0148). Each accepted submission is
  posted as one documented JSON shape, signed by Standard Webhooks, to Zapier,
  Make, n8n or your own code. Setup asks which tool first, then only what that
  tool needs; the signing secret is shown once, with Copy; an account shows
  its tool's logo; a test says what the receiver answered and how long it
  took, and a campaign's test carries its own questions. Retries run for about
  a day. The page a lead came from, and its UTM tags, are recorded on the lead.
- Free names Pro's destinations as "more integrations, like Mailchimp, Brevo
  and webhooks" rather than every service (ADR 0147, amended).

### Changed

- Pro is one tier with every feature (ADR 0146). The `basic` and `elite` tiers
  are gone; the tiers are `free` and `pro`. A release builds one Pro ZIP,
  `wconvert-pro-v{VERSION}.zip`, and posts it to Nexus once per plan
  (`single-site`, `5-sites`, `unlimited`). One Pro loader and one Pro inspector
  are built, and the loader budgets are Free 14,720 B and Pro 27,712 B.
  Every premium rule and design is tagged `pro`; a new test fails on any
  `tier` that is not a real tier, because an unknown one reads as free.
- Pro: the licence SDK (`veronalabs/wp-premium-sdk`) moves from 1.0.0-beta.8
  to 1.0.0-beta.9, which needs Nexus v2.3.1 or later (the update check sends
  the key in a header, not in the URL).
  - The account sign-in belongs to the site, so every administrator sees and
    can end the same sign-in; nobody is refused as "another administrator".
  - A copy the store has no activation for on this address
    (`not_activated_here`) gets no updates until it is activated here.
  - Replacing the key with the same key in other letter case no longer frees
    the seat it just took.
  - A sign-in error, such as an account with no licences (`no_licenses`),
    comes back to the License page with its code.
- Pro: the licence SDK moves on to 1.0.0-beta.10, which needs Nexus v2.4.1 or
  later (account sign-in uses PKCE).
  - The update check sends this site's address, so the store can refuse the
    build to a site its licence does not cover.
  - A cancelled licence reads as turned off, not invalid.
  - Activating a subscription licence stores its current expiry date.
- Pro: the licence SDK moves on to 1.0.0-beta.11. A site removed from the
  licence in the store account now says "This site isn’t on your license" and
  stops getting updates; before, it kept reading as active.

### Fixed

- "Explore Pro", Pro's buy link on the License page and Pro's Plugin URI go to
  wconvert.io/pricing/. They pointed at wconvert.io/pro/, which does not exist.
- Leads: when the server fails while the list is loading, the page shows
  one "Try again", and it reloads the list. The line saying how long
  submissions are kept now loads after the list, and a campaign-names error
  shows only beside a loaded list. Before, either could show its own error
  and "Try again" first, and that button reloaded only itself, not the list.
- The loader size limits are now Free 14,720 B, Basic 25,472 B, Pro 27,040 B
  and Elite 27,712 B (gzip on Node 22), approved by Mostafa on 2026-10-12.
  The "is not" rule (#244) was measured on Node 20's gzip, and the template
  polish (#251: 14px minimum text, new close button) went in while CI was not
  running, so both had grown past the old limits unnoticed.
- The MySQL journey check loads its test destination type by file path, so it
  runs again now that the plugin starts from `packages/autoload.php`.
- The inline visual test looks for the "Phone view" switch, its name since
  ADR 0142.
- Changes asked for in the second WordPress.org plugin review (October 2026):
  - The content lock block and shortcode escape their markup after the
    `wconvert_content_region_html` filter as well, with the same rules as the
    content inside, so whatever a filter returns is escaped before output.
    The region's own `data-wconvert-*` attributes and Pro's attribute rename
    still come through.
  - The Pro "lock from here" divider block prints nothing instead of
    returning its saved content unescaped.
  - The hourly recovery sweep and the daily lead prune are scheduled on
    `init` instead of `plugins_loaded`. Scheduling earlier made WooCommerce
    load its translations too early, which WordPress logged as a
    `_load_textdomain_just_in_time` notice on every dashboard load.
- Changes asked for in the first WordPress.org plugin review (October 2026):
  - The spam-protection verification page loads its styles from a stylesheet
    printed by WordPress, not an inline `<style>` tag.
  - Data written into inline scripts (block editor list, admin settings,
    translations) is encoded with `JSON_HEX_TAG` and `JSON_HEX_AMP`, so a
    campaign name containing `</script>` cannot break out of the script.
  - The content lock block and shortcode pass the wrapped content through
    `wp_kses()` with the post rules, plus the iframe that video embeds use.
  - The three public REST routes (capture, beacon, verification page) declare
    `__return_true` as their permission callback, so they say they are public
    where they are registered.
  - Network activation on multisite is refused with a message. Activate
    WConvert on each site instead.
- On PHP older than 8.1, WConvert now shows a notice and stays paused instead
  of crashing the whole site with a parse error. The plugin header's
  `Requires PHP` only blocks activation from the Plugins screen, not a site
  that moves to an older PHP or a WP-CLI run on one.
- The design library build stubs `home_url()`, so `bin/build.sh` runs outside
  WordPress again.
