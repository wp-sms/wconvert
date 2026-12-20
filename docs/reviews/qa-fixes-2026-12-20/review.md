# QA fixes review evidence (2026-12-20)

Targeted template, renderer, and loader fixes for GitHub issues `#518`–`#523` on branch `fix/qa-issues-518-523`.

## Edited designs and setups

| Setup | Design | Issue | Fix |
| --- | --- | --- | --- |
| `release-notes-signup` | `changelog` | `#520` | Set `placeholder: "muted"` (`6.66:1` contrast) |
| `final-hours-sale` | `last-call` | `#520` | Set `placeholder: "muted"` (`8.50:1` contrast) |
| `early-access-launch` | `lookbook` | `#520` | Set `placeholder: "muted"` (`7.26:1` contrast) |
| `new-batch-first-look` | `polaroid` | `#520` | Darkened `border` from `#8c8174` to `#756b5f` (`>= 4.01:1` input edge contrast) |
| _(standalone Pro bar)_ | `ribbon-tag` | `#520` | Scoped field `n3` tokens `fg: "#1d2b24"` (`14.75:1`) and `placeholder: "#54635b"` (`6.34:1`) |
| _(standalone Pro bar)_ | `ticker-line` | `#520` | Set `placeholder: "muted"` (`8.19:1` contrast) |
| `repair-advice-request` | `request-folio` | `#521` | Increased mobile `narrow.pad` top padding to `3.25rem` across all 3 steps so `320px` touch close clears eyebrow copy |
| `winter-snowglobe-society` | `winter-snowglobe-society` | `#521` | Increased Step 2 end-panel top padding to `60px` so RTL touch close clears serif ascenders |
| `custom-project-start` | `project-workboard` | `#522` | Moved disclaimer below Section 03 split so the email input and submit button align along their bottom edge (`0px` delta) |

## Affected collections

- `service-enquiries` (references `repair-advice-request`, updated `design_hash` for `request-folio`)
- `christmas-new-year-2026` (references `winter-snowglobe-society`, updated `design_hash` for `winter-snowglobe-society`)

## Verification evidence in this folder

- `designs-audit.json`: `library-polish.mjs audit` across all 9 edited designs (320–1440px, LTR + RTL, 304 cases, `0` flagged).
- `campaigns-audit.json`: `library-polish.mjs audit` across all 7 edited setups (320–1440px, LTR + RTL, 240 cases, `0` flagged).
- `boards-ltr/` and `boards-rtl/`: 320px phone and 1280px desktop contact sheets for every edited design and setup in both LTR and RTL, visually inspected.
- `journeys-all.json`: `template-studio-refresh.mjs all` browser rehearsal (`345/345` setups passed validation, simulated failure/retry, and completion).
- `wordpress-live.json`: live WordPress + `wconvert` + `wconvert-pro` Playwright verification (`#518` empty-state recovery, `#519` centered fixed-width floating bars in LTR/RTL, `#520` live input/placeholder styles, `#521` `<html dir="rtl">` + `<body dir="rtl">` + `320px` touch close clearance, `#522` `0px` input/button baseline delta).
