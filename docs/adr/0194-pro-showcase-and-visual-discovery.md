# 0194: In-app Pro showcase, illustrated discovery strips, and milestone card

Date: 2026-12-22. Status: accepted.
Amends [0097](0097-harbor-is-the-shared-admin-frame.md), [0116](0116-free-shows-nothing-it-cannot-run.md),
[0143](0143-license-page-and-updater.md), [0147](0147-free-names-what-pro-adds-where-it-is-wanted.md),
[0189](0189-links-to-our-sites-carry-one-scheme.md), and `tools/design-system/GUIDELINES.md` §6, §8, §9, §14 and §18.

## Context

After ADR 0147, Free carried two static links (header and Settings) plus muted
text-only hints inside five menus. Seven of Pro's ten modules — WooCommerce cart
recovery and sales attribution, auto inline placement, content lock, reopen
buttons, external analytics (GA4/GTM/Plausible), and email/domain spam filters —
were invisible or barely hinted at in Free, and clicking "Explore Pro" bounced a
merchant off-site before they could see what Pro added for their own site.

## Decisions

**1. Dedicated in-app `#pro` showcase page.**
Free registers `PRO_PAGE` (`#pro`, lazy-loaded via `resources/admin/src/showcase/page.ts`
with an eager `ProSkeleton`), linked from the header pill (`Explore Pro`), the
WordPress WConvert submenu (`WConvert Pro`, gated on `ProHints::shown()`), the
Plugins row action link (`Explore WConvert Pro`, gated on `ProHints::shown()`),
Settings' illustrated `MoreWithPro` card, and the service footer.

The page renders purely local, bundled copy and inline token-driven SVG
illustrations — zero remote calls, zero Pro runtime code, and zero third-party
brand SVG assets in the Free ZIP. It includes:
- An espresso hero with hover-triggered preview illustration and honest value
  checks (one Pro, all 10 modules, unlimited views and leads).
- A dynamic **WooCommerce Spotlight** rendered **only** when WooCommerce is
  active (`hasWooCommerce()`).
- An interactive **4-format mini-stage** (`Floating bar`, `Slide-in`,
  `Fullscreen`, and clickable `Reopen button`).
- A 6-card illustrated grid covering all 10 Pro modules.
- A compact Free vs Pro comparison table (omitting WooCommerce on non-store
  sites).
- An `"Already bought? Download"` link to `PORTAL_DOWNLOADS_URL` (replacing the
  inline download text in the top header bar; `MoreWithPro` keeps its copy too).

If opened on a Pro install, `#pro` renders a calm active confirmation instead of
Free copy.

**2. Contextual Ice-Blue discovery strips and lazy Feature Spotlight modal.**
Free keeps ADR 0116's rule that locked controls are never drawn as broken inputs,
and ADR 0147's rule that repair states never name Pro. Where a Free merchant is
already configuring a relevant task — Display Rules (`When` and `Who`), Manual
Inline Placement, Settings → Connections & Destinations, Settings → Spam
Protection (only when no broken Pro filters exist), Analytics Overview,
Creation Step 1 (`More goals with WConvert Pro`), Campaign `⋯` menu (`Split-test
(A/B)`), and Template Inspect (`Included with WConvert Pro`) — Free may show a
compact Ice-Blue discovery surface gated strictly on `ProHints::shown()`.

Clicking **Preview** opens a **lazy-loaded** `ProSpotlightModal` with an
animated SVG preview, a Replay button, three concise bullets, a link to `#pro`,
and a tagged pricing CTA.

**3. Dismissible milestone card above Campaigns.**
`ProMilestoneCard` (`src/Onboarding/ProMilestoneCard.php`,
`POST /wconvert/v1/pro-milestone/dismiss`) shows a single warm-paper card above
Campaigns only when **all** conditions hold:
- `ProHints::shown()` is true and `ProHints::proInstalledInactive()` is false;
- the getting-started checklist is hidden (`checklistHidden === true`);
- the review card is not showing (`reviewAsk === null`, preserving strict
  one-card-at-a-time stacking);
- the current user has not permanently dismissed it (blog-scoped user meta
  `wconvert_pro_card_dismissed_{blog_id}`, removed in `uninstall.php`);
- lifetime headline conversions reached `ProMilestoneCard::THRESHOLD` (10), read
  through `StatsRepository::totalConversions()` and cached for 1 hour in a
  non-autoloaded transient (`wconvert_pro_milestone_count`).

No database tables or columns are added.

**4. Calm-at-rest, hover-triggered motion exception.**
Harbor remains static everywhere else. Elements carrying `.wconvert-pro-motion`
(hover-triggered Pro preview illustrations and the 4-format stage) are excluded
from `index.css`'s static reset so smooth hover and replay animations run cleanly
while remaining completely still at rest. `@layer base`'s
`prefers-reduced-motion: reduce` rule outranks `@layer utilities` and continues
to silence every animation for users who request reduced motion.

**5. Fixed UTM spots and Pro-installed-inactive behaviour.**
Adds five fixed `utm_content` values to `ProSurface` (`shell/docs.ts`):
`pro-page-hero`, `pro-page-formats`, `pro-page-footer`, `template-inspect`, and
`spotlight-modal`. Whenever `proInstalledInactive` is true, every Pro surface
flips to **Activate** linking directly to `plugins.php` (same tab), and the
Plugins row action and milestone card stay hidden.

## WordPress.org compliance

- **G5 (no trialware):** Zero Pro code or `admin_markers` ship in Free; verified
  by `bin/check-admin.mjs`, `bin/check-loader.mjs`, and `bin/verify-source-contract.sh`.
- **G7 (no phone-home / tracking):** Zero external requests; all illustrations
  are inline SVGs; links carry fixed static UTMs only.
- **G9 (honest marketing):** No fake urgency, countdowns, or exaggerated claims;
  no "upgrade" wording anywhere in Free's built admin JS.
- **G11 (respect wp-admin):** Zero admin notices outside WConvert screens;
  native contrast-safe WP submenu entry; milestone card is permanently
  dismissible per user and disabled via `wconvert_show_pro_hints`.
