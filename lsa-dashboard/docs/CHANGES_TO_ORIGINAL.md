# Changes made to the original dashboard

The original single HTML file was split into `css/styles.css`, `js/processing.js` and `js/app.js`, extracted
mechanically from your file (not retyped), so the code is character-for-character the original except where listed here.

## Left exactly as it was
* All CSS (the colours, layout, dark mode, Kannada font settings). Only new rules were appended at the end.
* All view code: `derive`, `viewOverview`, `remaining`, `viewHabs`, `viewPolitics`, `viewIssues`, `viewPeople`,
  `viewQuality`, `drawer` and the filters, charts, tooltips, hash routing and keyboard handling. A script comparing each
  function with your file reports them identical.
* The cleaning pipeline: text and Kannada normalisation, placeholder removal, party-lean classification, caste standardisation,
  percentage correction, phone extraction, habitation spelling match, duplicate merge, issue themes, cross-sheet checks,
  coverage tracking, and the cleaned-Excel export. Sheet detection (`SHEET_NAMES`, `findSheet`) and header matching
  (`colFinder`, `isRowHeader`) are untouched.

## Replaced (environment-specific integrations)
| Original | Now |
|---|---|
| `window.claude`, `claude.use('db')` shared store (chunked documents `c0…cN`) | Supabase tables `uploads`, `datasets` (one jsonb row), `app_state`, written through `publish_upload()` |
| `claude.use('user')`, `user.can('data.write')`, `canEdit()`, `isOwner()` | Supabase Auth plus `profiles.role` (`admin` / `viewer` / `pending`) enforced by Row Level Security |
| `claude.use('downloads')` `dl.save(...)` | Browser download of a Blob (administrators only) |
| `onSnapshot` on the shared document | Supabase Realtime on `app_state`, plus 60 s polling and refresh on tab focus |
| `localStorage` as fallback database (`saveLocal` / `loadLocal`, 10 s timer) | Removed. The central database is the only source of data |
| `<meta name="claude:viewport-fit-sides">` and the wrapper `<style>` of the export | `css/base.css` with the equivalent page reset |
| Libraries from CDN | `vendor/xlsx.full.min.js` and `vendor/supabase.js` served from your own site |

## Added
* Sign-in, forgot/reset password, "waiting for access" and "database not connected" screens; user and role chip, sign out.
* **Pre-publish validation** (`validateWorkbook`, `validateDataset` at the end of `processing.js`). They only *report*; they do not change any cleaning rule.
  * Blocking errors: any of the six sheets missing; no header row; required columns missing or renamed (Master: Date, AC No, Habitation, Caste 1 Name; target list: AC No, AC Name, Village; category sheets: AC No, Habitation); no Master rows; empty target list; no habitation in Master matching the target list (wrong workbook); no readable dates; file that is not an Excel workbook; file over 40 MB.
  * Warnings shown after upload: optional Master columns not found, caste column block incomplete, category sheet with no rows yet, habitations not in the target list.
  * In the original, a missing category sheet only produced a warning and the upload went ahead; it is now blocking, as the brief asks for all mandatory sheets to be validated before publishing.
* Upload progress window (nine steps with a progress bar), success summary, and clear failure messages.
* Upload history window (administrators).
* Auto / Light / Dark theme button (the original had light and dark themes but relied on the host to choose).
* Content-Security-Policy and other security headers.

## Two corrections to the cleaning pipeline (marked `HOSTED-FIX` in `processing.js`)
Found while testing duplicate handling. Both are in the "merge duplicate habitation rows" step, and only affect habitations
submitted twice. To undo them, delete the two blocks marked `HOSTED-FIX 1` and `HOSTED-FIX 2` (the original line was
`if (!newer.castes.length) newer.castes = older.castes;`).

1. **Issue themes and "blank:" notes went stale after a merge.** When a later row had blank fields that were filled in from
   the earlier row, the themes (Roads, Drinking water, …) and the "blank: administrative issues, population" note were still
   computed from the blank version. Result: a merged habitation lost its theme chips, did not count in *What villages report*,
   and showed a false "blank" warning even though the text was present. They are now recomputed after the fill, using the same rules.
2. **Lean estimate and contacts did not follow copied caste data.** If the later row had no caste block, the earlier row's castes
   were copied but not the lean estimate, caste total or influencer contacts derived from them, so the habitation showed
   "Unclear" and lost its contacts. They are now copied together.

Neither changes a classification rule or a calculation; both make the merged record consistent with the data it already contains.

## New workbook format and tabs (December 2026, requested change)
* `processing.js`: reads **Master - Final** as the master sheet (also still "Master"); the four section sheets are optional; when the
  Top 30 sheet has a column for a section, the 1/0 values in it set that section's completion. New outputs: `sec` per record,
  `inMaster`/`evidence` per target, `coverageSource`, issues `marked-complete-no-master`, `marked-complete-section-empty`,
  `data-not-marked-complete`, and a "Row in Master" column in the Coverage Tracker export. Every cleaning rule is unchanged.
* `app.js`: the Habitations, Politics, Local issues and Contacts tabs became Master – Final, Political Parties, CPS & Admin Issues
  and Hotspots & Influencers (the Contacts view is embedded in the latter); a Caste Demographics tab was added (the caste-lean card moved
  there from Politics). Overview gained "Section completion by constituency". Existing view code was reused; new code is in the
  block "the four survey sections".

## Interface redesign (December 2026, requested change)
* `index.html`, `css/styles.css`: app shell with a left sidebar; Data quality pinned at its bottom; responsive (the sidebar becomes a top strip on small screens).
* `app.js`: dashboard-wide filters (`G`, `scopeOf`, `rescope`), `go()` for click-through navigation, key insights, hero summary, clickable charts.
  The per-tab constituency/lean selects were replaced by the global bar. Calculations and cleaning are unchanged; `full` is the whole upload,
  `ds` is the filtered view that the presentable tabs draw from.

## Date reading fix (December 2026, reported bug)
The original code read every date typed as text as month-first (06-11-2026 = 11 June). Workbooks whose staff type day-first dates (06-11-2026 = 6 November)
therefore showed the wrong months. `processing.js` now decides the order for the column: values with a day above 12 settle it, then plausibility
(no dates in the future, a compact survey period), then the column heading. Each value that can only be read one way is read that way.
Real Excel date cells are unaffected. Data quality shows a note saying how text dates were read, and a warning for any date in the future.

## Not changed, but worth knowing
* Dates are interpreted in the browser's time zone (see README, Known limitations).
* `phone-invalid` and similar counters count one per Master row, so a habitation submitted twice with the same bad number counts twice in "fixes applied" (the row-level notes are correct).
