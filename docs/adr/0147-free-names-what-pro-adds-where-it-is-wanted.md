# 0147: Free names what Pro adds where it is wanted

Date: 2026-10-13. Status: accepted.
Amends [0015](0015-enforcement-is-by-non-registration.md),
[0029](0029-the-free-contract-is-proven-at-the-source.md),
[0106](0106-question-journeys-extend-the-paid-loader.md),
[0116](0116-free-shows-nothing-it-cannot-run.md) and
[0146](0146-pro-is-one-tier.md), and GUIDELINES §8 and §14.

An audit of the free ZIP found two problems. First, free's admin bundle still
carried Pro's journey editors — questions, results, "Only if…", answer lines,
the branching add-screen dialog — behind `wconvert_journeys`, a filter only Pro
adds. That is a feature switched off in free's own code, which is what
wp.org's Guideline 5 (trialware) describes, and it made the readme's "None of
that code is in this plugin" untrue. Second, free's copy still leaked Pro: a
padlock and "comes with WConvert Pro" on the Flow map, "or upgrade" in the
journey notice, a Pro-only docs link on suspended campaigns, "a matching
plan" in design transfer, and Pro features in Help's searches.

ADR 0116 answered upsells by hiding everything: free named Pro only in the
header link and one Settings list. A merchant hunting for exit intent learned
nothing where they looked. This ADR keeps 0116's rule that a locked feature is
never drawn, and adds one line of text where the missing feature would sit.

## Decisions

**1. Journey authoring is Pro's code, in Pro's bundle.** Free's
`resources/admin/src/journeyAuthoring.ts` is a seam with two slots: `question`
(the element inspector's question settings) and `useAuthoring`, a hook the
screens editor calls with a `JourneyEditorContext` — the draft, where the
panel is, and the editor's own moves. Pro's `pro/modules/journeys/admin/`
fills both from its admin entry, eagerly (a repair focuses a condition on the
next frame; a lazy chunk would leave nothing there). *Amended by
[#397](https://github.com/wp-sms/wconvert/pull/397): no longer at entry load.
The entry registers a `renderExtensions` loader that fills both slots, and the
builder's boundary awaits it before its first render. The slots are still set
before anything reads them, which is what "eagerly" was for, and the journey
editor is off Pro's main file.* Free renders none of it.
`journeysSupported()` and `wconvert_journeys` stay the server's word on whether
the module shipped. An empty slot while the flag is true is a build bug, and
`pro/tests/js/journey-authoring.test.ts` catches it.

Free keeps linear screens, the read-only Flow map, the neutral repair notice,
and two ways out of a journey draft it cannot publish: **deleting** its result
and question screens (the rules on removed answers go with them), and **"Make
it a straight campaign"**, one undoable edit that drops the graph, lines,
conditions, results and question-only screens, or says why it can't (nothing
or more than 7 screens left). A graph draft needs the second: the `graph` key
alone is a Pro element to `CaptureJourney::requiresPremium()`.

**2. The absence is proven on every pull request.** `bin/check-admin.mjs`, a
program of its own beside `check-loader.mjs` (ADR 0029: one per condition, no
flags), scans free's built `public/admin/**` and `public/inspector/**` for each
module's `admin_markers` in `module.json` — strings its admin code carries and
free's never does — and for the word "upgrade". It does not run the
premium-identifier scan: the hints below name Pro's rule types on purpose.
Nor does it scan for the product name, which `tierProductName()` builds at
runtime. It fails on `main` as of `aeef6f95`.

**3. Contextual hints, under eight rules.**

1. **Free installs only.** A Pro install supplies every member (ADR 0146).
2. **Only for people who can act on it:** the user can `install_plugins`. A
   multisite site admin, or a client given `manage_options`, sees none.
3. **Text, never a control.** *Amended by [ADR 0156](0156-the-catalogue-is-one-design-per-object.md) for one surface: in the design picker a Pro design may be a locked image card (a picture and a link, still never a control), under rules 1, 2 and 7.* *Amended again by [ADR 0171](0171-one-template-gallery.md): that card is now in the one template gallery, in creation and in the editor, and a format only Pro's cards use says so in the gallery's Format select as "Slide-in · Pro" — an option's label, not a line beside it.* *Amended by [ADR 0194](0194-pro-showcase-and-visual-discovery.md): contextual Ice-Blue discovery strips, Creation Step 1 Pro goal preview cards, the Template Inspect callout, and the Campaign `⋯` A/B spotlight row may open a lazy-loaded Feature Spotlight preview modal or navigate to `#pro`, still under rules 1, 2, 5, 7 and 8 and still never drawing broken locked controls.* One plain line at the end of a list: no
   padlock, no greyed item, nothing selectable, no modal, no badge or count,
   never blocking a task.
4. **At most one visible at a time.** A menu's hint exists while its menu is
   open. ~~The format picker's sits in the design browser, a modal, so it never
   shares a viewport with the Flow map's.~~ *Corrected by [ADR 0171](0171-one-template-gallery.md): the format
   picker's line is gone; the gallery's "· Pro" option labels and locked cards
   say it, inside the modal.* *Amended by [ADR 0194](0194-pro-showcase-and-visual-discovery.md): the Plugins screen carries one quiet "Explore WConvert Pro" action link to `#pro` (still never a banner or notice, and omitted when Pro is installed inactive), and Campaigns may show the dismissible milestone card only when neither the Getting Started checklist nor the Review card is visible.* Never in the dashboard, ~~the Plugins
   screen,~~ the block editor, admin notices, the front end or the inspector.
5. **Bundled copy, no remote call.** Links carry fixed UTMs only (G7). *Amended by [ADR 0189](0189-links-to-our-sites-carry-one-scheme.md): the surface moved from `utm_medium` to `utm_content`, in one scheme for every link to our sites; the fixed-values rule stays.*
6. **Names come from data, not copy.** Rules from the `locked` members the
   menu already holds; destination services from `tiers.json`'s
   `destinations` (Pro's types are not registered on a free install, so the
   registry cannot name them — `TierManifestTest` keeps the list in step with
   each Pro type's `label()`), *amended by [ADR 0148](0148-the-webhook-signs-by-standard-webhooks.md):
   the list stays the source of names, but the Destinations hint says them as
   one general phrase — "more integrations, like Mailchimp, Brevo and
   webhooks": the first two services, then "webhooks" where Pro has the
   webhook — because every label no longer fits a line*; ~~formats from `DISPLAY_TYPES`
   minus the free ones~~ *formats from the gallery's own cards: one whose every
   card is locked is labelled "· Pro" ([ADR 0171](0171-one-template-gallery.md))*; the product from `tierProductName('pro')`; joined by
   `Intl.ListFormat` in the admin's locale. A feature that becomes free drops
   out without a copy edit. Two placements name one feature with no list to
   read it from — the Flow map's "Quizzes that branch on answers" and the ⋯
   menu's "A/B testing" — so those are fixed phrases, but each still shows
   only while its feature is absent (no journey authoring registered; the
   `variants` availability `locked`).
7. **Absence after Pro is removed still names no product** (0116 §3). Repair
   states and hints are different things.
8. **On by default.** `add_filter('wconvert_show_pro_hints', '__return_false')`
   removes the hints for agencies and white-label builds. The header link and
   the Settings list are not hints and are not affected.

The server decides: `ProHints::shown()` (rules 1, 2, 8) arrives as
`wconvertAdmin.proHints`; absent reads as no.

**4. The approved shape** (prototype claude.ai/artifact/8QaXatDqmDbHk3AkWVfEqh,
shape B): *"Also in WConvert Pro ↗: About to leave, Scrolls back up, Clicks a
button or link."* No icon of any kind. The link names its destination, opens a
new tab, says so to a screen reader, and its ↗ mirrors right to left.

*Amended by [ADR 0189](0189-links-to-our-sites-carry-one-scheme.md): the last column's values are now `utm_content`, and `utm_medium` is `plugin` on all of them. "Compare plans" on a refused rule is `rule-picks`.*

| Surface | Where | ~~`utm_medium`~~ `utm_content` |
|---|---|---|
| Add rule menu | the list menu's `footer`, outside the arrow-key list | `rule-menu` |
| ~~Format picker~~ | ~~under the design browser's Format select~~ — gone; see rule 3 ([ADR 0171](0171-one-template-gallery.md)) | ~~`format-picker`~~ |
| Flow map | after "Every visitor sees these screens in order." | `flow-map` |
| Destinations | below the provider tiles | `destinations` |
| Campaign ⋯ menu | the last row, an `OptionItem` link with no feature icon | `campaign-menu` |

The header link is `header` and the Settings list `settings-list`. The
downloads link carries none: it serves people who already bought. *[ADR 0189](0189-links-to-our-sites-carry-one-scheme.md) keeps that exemption for every account and license link on `my.wconvert.io`.*

**5. Pro installed but inactive** (`ProHints::proInstalledInactive()`: Pro's
file in `get_plugins()`, the user can `activate_plugins`). The hint, the header
and More with Pro say Pro is installed and *"Activate it"* — the header in
those words, the hint as *"Also in WConvert Pro, which is installed: a, b.
Activate it"*, keeping its list — and link
`plugins.php`, in the same tab, so without ↗.

## Consequences

- `ProHint` and `ProHintItem` (`shell/ProHint.tsx`) are the only way a hint is
  drawn; a new placement passes a ~~`ProMedium`~~ `ProSurface` ([ADR 0189](0189-links-to-our-sites-carry-one-scheme.md)) and its feature names.
- Content lock stays a pass-through so saved posts read cleanly; there is no
  lock in free.
- Suspended campaigns carry `suspended_needs` (the missing plugin, or null) so
  "What to check" links the WooCommerce docs topic, and the Pro guide only
  where Pro is installed.
- ~~"Why no popup?"~~ "Inspect campaigns" appears in the admin bar only once a campaign is published.
- Rejected: a padlock or premium icon on the line. In this admin grey + lock
  means a `locked` item, and an item-shaped upsell is what a reviewer reads as
  trialware.
