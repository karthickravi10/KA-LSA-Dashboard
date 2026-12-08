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

## Dates: mm-dd-yyyy everywhere (December 2026, reported bug)
* Every date on screen (header, charts, tables, history, drawers) and in the cleaned Excel is shown as **mm-dd-yyyy**.
* Reading: real Excel dates are used as they are. Text dates are read as mm-dd-yyyy (the workbook heading). If a text column is provably typed
  day-first (values like 13-11-2026, and reading it that way gives the tighter survey period) it is read day-first and reported once in Data quality.
* Safety nets (Data quality): a date far from all the others whose day and month, swapped, fit the survey period is corrected and listed
  (*Day and month look swapped*); any other far-off date is listed (*Date far from the others*); future dates are listed. Nothing is changed silently.

## Political analysis and analytical data quality (Politics and Data quality tabs)
* **Reported inclination, not voter preference.** Each caste answer in each habitation is read once (`classifyInclination`) into BJP-dominant, INC-dominant,
  JD(S)-dominant, Multiple parties / split, Unclear (text, no party readable) or Missing (blank). Two slots naming the same caste in one habitation are merged
  (a disagreement is a *Conflicting* entry); duplicate habitation rows were already merged, so nothing is counted twice.
* **Removed:** the population-weighted "estimated lean %" (caste % × habitation population, splits shared equally). It assumed shares that the source never states.
  Caste population is now used only to order the largest castes.
* **Percentages only when written.** If an answer itself says "60% BJP, 40% INC" those numbers decide the class; a stated minority (e.g. "25% BJP") is not called
  BJP-dominant and is flagged. Nothing is assumed otherwise.
* **Habitation level** (`habCat`): a habitation is shown under a party when more of its caste answers name it than any other answer; otherwise Multiple / split.
* **Charts:** *Estimated lean by constituency* (records used, Multiple and Unclear separate, labelled survey-based) and *How each caste group leans*
  (habitations covered, valid/unclear/conflicting/missing, small-sample badge, and a visible "not the preference of the whole caste" note when every answer names one party).
  A methodology note sits under the charts. Constituency and other filters still apply.
* **Data quality > Political Data Validation and Analytical Flags:** nine checks (single-party concentration, high concentration, insufficient coverage,
  unclear, conflicting, split, requires review, missing, possible mismatch) with affected-record counts, constituency / category / caste / text filters, and for every
  flag the constituency, habitation, caste, original response, automatic class and suggested action. Thresholds (`POL`): small sample under 5 habitations,
  high concentration 80% of at least 5 valid answers, conflict when a second party has 2+ answers and 25%+ of valid answers.
* **Manual correction without overwriting:** an optional sheet named **Political Review** (AC No, Habitation, Caste, Corrected classification, Reviewer note). The original
  text is untouched; the automatic class is kept beside the correction; reviewed answers are marked and counted; unmatched or invalid rows are reported.
* **Cleaned Excel:** new sheets *Caste Inclination* and *Political Flags* (with blank "Corrected classification" and "Reviewer note" columns to copy into Political Review).
  The *Cleaned Master* column "Reported inclination (habitation level)" replaces the four estimated-percentage columns.
* Older saved datasets are re-classified when loaded (`enrichPolitics`), so no database change is needed. One spelling variant of Congress (ಕಂಗ್ರೆಸ್/ಕಂಗ್ರೇಸ್) was added to the party keywords.

## One concluded inclination per habitation, hotspot columns, CPS icons and highlights
* **No "Multiple" at habitation level.** Each habitation is concluded as BJP, INC or JD(S) from all four forms. Points (configurable in `W` in `processing.js`):
  current political scenario and standing 3, local body scenario 2, party position 3 for 1st and 1 for 2nd, each caste leaning to one party 1, each influential
  person or hotspot entry naming one party 0.5. A tie goes to the party ahead in CPS, then Political Parties, Caste, Hotspot; if still level, to the party whose
  castes hold the larger share of the habitation (caste % as written). "Unclear" only when no form names a party or the tie cannot be broken. These weights and the
  tie-break order are a judgment call; change `W` / `FORMS` if the team prefers others.
* **Confidence** (High: three or more forms agree and no tie; Medium: two; Low: one form or a tie) is shown beside every conclusion, with a "Close calls only"
  filter, and the drawer lists every point behind the conclusion.
* **Caste leaning** uses the caste's own answer plus the "Influential castes" columns under each party. A "Multiple" caste answer shows the party names
  (e.g. Multiple: BJP + INC) and is settled only if the influential-castes column names exactly one of them. The original answer is never overwritten; a
  disagreement is flagged.
* **Local body scenario and current political scenario / standing** are highlighted for every habitation: a panel with a row per habitation (CPS tab, and the
  Political Parties tab), a block at the top of each habitation record, and highlighted lines in "Issues as reported".
* **Hotspot & Influencer Details:** icons on every item and one column per category (Temples, Festivals, Apolitical individuals, Media persons, Social media,
  NGOs, Caste associations, Labour unions, RWA), sticky habitation column, long cells expandable.
* **CPS & Admin Issues:** an icon for each issue theme (roads, water, drainage, power, health, schools, farming, jobs, housing, transport, welfare).
* **Cleaned Excel:** columns for concluded inclination, confidence, points per party, and the party read from the local body and political-standing answers.
* New insights: concluded inclination, a constituency that differs from the overall picture, close calls, and habitations where local body and political
  standing name different parties.

## Fix: "no party read" on local body and political standing text
* **Cause:** the old reader counted how many parties a sentence names and treated two or more as "Multiple", so a sentence such as "traditionally BJP, but people now vote INC"
  gave no party at all, although it clearly favours INC.
* **Now** (`leadParty` in `processing.js`) the wording is weighed, not the names counted: favouring words (inclination, support, vote, strength, now / currently, and the Kannada
  equivalents) count more; "traditionally / earlier / even though" and the Kannada "…ದ್ದರೂ" ending count less; "weak / setback / anti-incumbency / lost" and "edge over X" count against that party;
  the part after "but / however / ಆದರೆ" outweighs the part before; written shares ("60% INC, 40% BJP", "50-40-10 respectively to INC, BJP, JD(S)") decide when given.
* A real tie (50:50, "equal", "both", ಸಮಬಲ) is shown as **"BJP + INC level"**, with the reason in the tooltip. A text that names no party at all is shown as **"no party named"**.
  The label "no party read" no longer exists. The cleaned Excel carries the same wording. Older uploads are re-read on load, so no re-upload is needed.

## Added: "Sync Google Sheet" (on demand)
* `sync/sheet-sync.mjs` + `scripts/sync-sheet.mjs` + `.github/workflows/sheet-sync.yml`: a GitHub Actions job reads the Google Sheet through a service account, runs the same `validateWorkbook` / `cleanWorkbook` / `validateDataset` code as a manual upload, and publishes through the same tables and `publish_upload()` as a dedicated administrator account. No service-role key anywhere; `supabase/schema.sql` is unchanged.
* `src/worker.js` (+ `wrangler.toml`): a very small Worker. `/api/sync` is administrators-only; it starts that workflow and reports the run. Everything else is still static.
* The dashboard shows a **Sync Google Sheet** button to administrators, only when the Worker is configured; it follows the run and reloads the data. No schedule.
* Details and set-up: `docs/GOOGLE_SHEET_SYNC.md`.

## Not changed, but worth knowing
* Dates are interpreted in the browser's time zone (see README, Known limitations).
* `phone-invalid` and similar counters count one per Master row, so a habitation submitted twice with the same bad number counts twice in "fixes applied" (the row-level notes are correct).
