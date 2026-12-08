# LSA Habitation Dashboard (hosted)

Your existing dashboard, hosted on **Cloudflare Pages**, with the data and logins on **Supabase**.
An administrator uploads the daily Excel workbook; it is cleaned in the browser with your existing
pipeline, saved centrally, and everyone who signs in sees the same latest data at the same link.

```
 Administrator's browser                         Supabase                         Other users' browsers
 ┌──────────────────────────┐   cleaned JSON    ┌───────────────────────┐  read   ┌──────────────────────┐
 │ SheetJS reads the .xlsx  │ ────────────────▶ │ uploads   (history)   │ ──────▶ │ same dashboard,      │
 │ processing.js cleans it  │   (RLS: admin)    │ datasets  (1 jsonb)   │         │ read-only            │
 │ validation before saving │                   │ app_state (live ptr)  │ ◀────── │ refreshes on change  │
 └──────────────────────────┘                   │ profiles  (roles)     │ realtime└──────────────────────┘
        static files from Cloudflare Pages      │ storage: original .xlsx│ + 60 s poll
                                                └───────────────────────┘
```

* **No Claude-specific APIs remain.** `window.claude`, `claude.use('db' | 'user' | 'downloads')` were replaced by
  Supabase Auth, Supabase tables with Row Level Security, and a normal browser download.
* **No service-role key anywhere.** The browser only holds the public anon key. The build refuses to run if it is given a secret key.
* **Excel is cleaned on the administrator's device.** The workbook itself is not sent for processing anywhere; only the cleaned result (and an audit copy of the original, admin-only) is stored.

---

## 1. What is in this folder

```
lsa-dashboard/
├── public/                     everything that gets published
│   ├── index.html              page shell (same header, tabs, layout as before)
│   ├── css/styles.css          your original CSS, unchanged, plus a small block for sign-in/modal
│   ├── css/base.css            page reset (replaces the wrapper styles of the old single-file export)
│   ├── js/processing.js        your cleaning pipeline (see docs/CHANGES_TO_ORIGINAL.md)
│   ├── js/app.js               your dashboard UI (6 tabs) + sign-in, roles, upload progress, history, download
│   ├── js/backend.js           the only file that talks to Supabase
│   ├── js/config.js            placeholder; replaced at build time from environment variables
│   ├── vendor/                 SheetJS 0.18.5 and supabase-js 2.120 (no CDN dependency)
│   └── _headers                security headers + Content-Security-Policy for Cloudflare Pages
├── supabase/schema.sql         tables, RLS policies, publish function, storage bucket, realtime. Run once.
├── scripts/build.mjs           build step: copies public/ to dist/ and writes config.js from env vars
├── sync/sheet-sync.mjs         Google Sheet -> dashboard sync (shared code); see docs/GOOGLE_SHEET_SYNC.md
├── src/worker.js               tiny Cloudflare Worker for the "Sync Google Sheet" button (/api/sync starts the GitHub job)
├── scripts/sync-sheet.mjs      the same sync from Node; used by .github/workflows/sheet-sync.yml (free scheduler)
├── wrangler.toml               Cloudflare deploy settings (assets directory = dist, Worker, schedule)
├── .env.example                the two variables to set
├── tests/                      test suites (see section 8)
└── docs/                       CHANGES_TO_ORIGINAL.md, SMOKE_TEST.md
```

## 2. Access levels

| | Administrator | Viewer | Pending (new account) |
|---|:--:|:--:|:--:|
| See all the tabs, charts, filters, habitation details | ✔ | ✔ | ✘ |
| Upload an Excel workbook (replaces the live dataset) | ✔ | ✘ | ✘ |
| Download the cleaned Excel | ✔ | ✘ | ✘ |
| View upload history | ✔ | ✘ | ✘ |

Roles are stored in `public.profiles` and enforced by **Row Level Security in the database**, not just by
hiding buttons. A viewer who calls the API directly is refused (this is tested). One honest caveat: a viewer
can already see the dashboard data in their browser, so the *Download cleaned Excel* button is hidden for them
but the same data could be copied out of the page by a determined viewer.

New accounts start as **pending** and see nothing until you grant a role (step 5). Nobody can promote
themselves; roles can only be changed from the Supabase SQL editor.

---

## 3. Deploy: step by step (about 30 minutes)

### A. Create the Supabase project
1. Go to <https://supabase.com>, sign in, **New project**. Choose a region near your users (for India, *Mumbai* / `ap-south-1`). Save the database password somewhere safe (you will not need it for this app).
2. Open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and click **Run**. It is safe to run again.
3. Open **Authentication → Sign In / Providers** (or *Providers → Email*): keep Email enabled and **turn off "Allow new users to sign up"**. Accounts will then be created only by you. (If you leave it on, strangers could create accounts, but they would stay *pending* and see no data.)
4. Open **Authentication → URL Configuration**: set **Site URL** to your Cloudflare address (you will have it in step B; come back and fill it in) and add the same address under **Redirect URLs**. This is needed for the "Forgot password" email.
5. Open **Project Settings → API** (or *API Keys*). Copy:
   * **Project URL** (`https://xxxx.supabase.co`) → this is `SUPABASE_URL`
   * the **anon / publishable** key → this is `SUPABASE_ANON_KEY`
   * Do **not** copy the `service_role` / *secret* key anywhere.

### B. Publish the site on Cloudflare
Cloudflare now offers two paths and the dashboard may show only the first. Either works.

**Option 1: Git-connected build (current "Workers" flow; no "output directory" field)**
1. Put this folder in a GitHub/GitLab repository.
2. Cloudflare dashboard → **Workers & Pages → Create application → Import a repository** and pick it.
3. Project name `lsa-habitation-dashboard`. **Build command** `npm run build`. **Deploy command** `npx wrangler deploy`. Leave root directory blank. The output folder is set in `wrangler.toml` (`[assets] directory = "./dist"`), which is why there is no field for it.
4. Under **Variables and secrets** for the *build* (shown on the creation page, or later at *Settings → Build → Variables and secrets*), add `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `NODE_VERSION` = `20`. They must be **build** variables, because the build writes them into the site; ordinary runtime variables are not seen by the build.
5. **Save and deploy.** You get an address like `https://lsa-habitation-dashboard.<your-account>.workers.dev`. Put it into the Supabase **Site URL** and **Redirect URLs** (step A4). Add your own domain later under *Settings → Domains & Routes*.

**Option 2: classic Pages project (has a "Build output directory" field)**
On the Create application page look for the small link *"Looking to deploy Pages? Get started"*, choose **Connect to Git**, then: build command `npm run build`, **build output directory `dist`**, environment variables as in 4 above. Before using this option, delete `wrangler.toml` from the repository (or replace its contents with `name = "lsa-habitation-dashboard"` and `pages_build_output_dir = "dist"`), otherwise Cloudflare reads the Workers settings instead.

**Option 3: no Git, deploy from your computer**
```
cd lsa-dashboard
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_ANON_KEY=your-anon-key npm run build
npx wrangler deploy
```
(Windows PowerShell: set `$env:SUPABASE_URL=...` and `$env:SUPABASE_ANON_KEY=...` first. `wrangler` will ask you to log in to Cloudflare the first time.)

If you open the site and see **"Database not connected"**, the two variables were missing at build time. Add them as build variables and redeploy.
If the page loads but the security headers are missing (see DevTools → Network → the page → Response headers for `Content-Security-Policy`), the sign-in and data still work; the `_headers` file is an extra layer.

### C. Make the first administrator
1. Supabase → **Authentication → Users → Add user → Create new user**. Enter the email and a password and tick **Auto Confirm User**.
2. In the **SQL Editor** run:
   ```sql
   select public.grant_role('you@example.org', 'admin');
   ```
3. Open your site and sign in.

## 4. Upload the first Excel workbook
1. Sign in as the administrator. The page says *Upload the daily Excel to begin*.
2. Click **Choose Excel file** (or drag the file onto the box). Later, use **Upload today's Excel** in the top bar.
3. A progress window shows each step: reading, checking sheets and columns, cleaning, verifying, saving, switching the dashboard over.
4. When it says **Upload complete**, all the tabs are filled in. Anyone who opens the link (and is allowed in) sees this data.

What happens if something is wrong: the window lists exactly what to fix (for example *Sheet not found: Political Parties*,
*Required column missing or renamed: Habitation*), nothing is saved, and the previous data stays live. If the database fails
part-way, the upload is marked **failed** in the history and the previous data stays live, because the switch to new data
happens in a single database transaction (`publish_upload`).

### Live data from the Google Sheet (optional)
Instead of uploading the Excel by hand, an administrator can press **Sync Google Sheet**: the team's Google Sheet is read and published the same way, about a minute later.
It runs only when pressed (free GitHub Actions + the free Cloudflare plan). Set-up is in **docs/GOOGLE_SHEET_SYNC.md**.

## 5. Give people access
For each person: create the user (Authentication → Users → Add user, *Auto Confirm User* ticked), then in the SQL editor:
```sql
select public.grant_role('someone@example.org', 'viewer');   -- read-only
select public.grant_role('someone@example.org', 'admin');    -- can upload
select public.grant_role('someone@example.org', 'pending');  -- switch access off
```
The person should reload the page after their role changes. They can use **Forgot password?** on the sign-in form to set their own password.
To see who has what: `select email, role from public.profiles order by role, email;`

## 6. How the pieces behave
* **Refresh for everyone.** Open dashboards listen to Supabase Realtime on `app_state` and also check every 60 seconds and whenever the browser tab regains focus. When a new upload is published they reload the data and show *"New data was uploaded. The dashboard has been refreshed."* Filters and the current tab are kept; an open detail panel is closed.
* **Central storage, not the browser.** Data is read from Supabase on every visit. Nothing is cached in `localStorage` (the browser only keeps the sign-in session and the light/dark choice).
* **Upload history** (administrators, *Upload history* button): upload ID, original filename, uploaded by, date and time, latest survey date, records processed, status (`published`, `superseded`, `failed`), and the error for failed ones. History rows are kept forever. The processed data of the last 10 superseded uploads is kept for rollback; older ones are pruned to save space. The original workbooks are kept in the private `workbooks` storage bucket.
* **One document per upload.** The cleaned dataset is a single `jsonb` row (no chunking), so there is no partial dataset to get out of sync. The app refuses anything over 40 MB; real datasets are far smaller.
* **Light/dark.** Follows the device setting by default, as before; the **Auto / Light / Dark** button in the header lets people override it.
* **Hash links** such as `…/#politics` open that tab directly.

## 7. Day-to-day and maintenance
* **Daily:** sign in, **Upload today's Excel**. Fix anything under *Data quality → Needs fixing at the source* in the Master sheet before the next upload.
* **Change the site:** edit files in `public/`, push to Git; Cloudflare redeploys.
* **Rotate keys / change Supabase project:** update the two Cloudflare variables and redeploy. The anon key is public by design.
* **Supabase free plan** may pause projects after a period of inactivity (check the current plan terms); a daily upload keeps it active. Check the plan's database size limit if you keep many past datasets (default retention is 10, set in `publish_upload`, `keep`).
* **Local preview:** `ALLOW_EMPTY_CONFIG=1 npm run build` then serve `dist/` (any static server). Without Supabase variables it shows the "Database not connected" page.
* **Content-Security-Policy** in `public/_headers` allows only this site, Google Fonts and `*.supabase.co`. If you later use a Supabase custom domain, add it to `connect-src`.
* **Optional extra lock:** if you want a second layer in front of the sign-in page, turn on **Cloudflare Access** for the Pages project (Zero Trust → Access → Applications).

## 8. Tests
| Suite | Command | What it covers |
|---|---|---|
| Data pipeline (110 checks) | `npm test` | sheet detection, validation messages, Kannada text, dates, duplicate merge, spelling match, coverage across the four forms, AC totals, percentages, caste names, party lean, phones, themes, JSON round trip, cleaned-Excel export; run under several time zones |
| Database (55 checks) | `tests/sql/reset-db.sh` then `tests/sql/rls_test.sh` (needs a local Postgres) | roles, Row Level Security for anon / pending / viewer / admin, publish and rollback behaviour, retention, stale-upload cleanup, storage bucket policy |
| Google Sheet sync (16 checks) and button Worker (9 checks) | `node tests/sync.test.mjs`, `node tests/worker.test.mjs` (need Postgres, as below) | fake Google / GitHub + real schema/RLS: service-account sign-in, publish, unchanged skip, force, failed Sheet keeps old data, no access, wrong password, non-admin; /api/sync admin-only, starts the workflow, no double start, clear GitHub errors |
| End to end (53 checks) | `tests/e2e/e2e.test.mjs` (needs Chrome and Postgres; see header of the file) | real Chrome → real supabase-js → real Postgres schema: sign-in, upload, all the tabs, Kannada rendering, second browser as viewer, permissions, refresh after new upload, failed-upload safety, download, CSP |

`tests/make-fixtures.mjs` builds the synthetic workbooks used by the tests (messy on purpose: Kannada and English, fractions,
dates in percentage cells, duplicate rows, misspelt habitations, bad phone numbers, missing sheets, wrong workbook).

**What the tests did not cover:** they ran against a Postgres loaded with `schema.sql` and a stand-in for Supabase's HTTP
layer, not against a live Supabase project (none was available while building this), and the Realtime websocket was not
exercised (the 60-second poll and focus check were). Run `docs/SMOKE_TEST.md` once after deployment; it takes about 10 minutes
and checks exactly those points on the real services.

## 9. Known limitations
* Dates are read in the browser's time zone. Time zones from UTC−11 to UTC+11 (including India) are correct; UTC+12 or later (for example New Zealand) would read Excel dates one day early. This is in the original pipeline and was left unchanged.
* Roles are read when a page loads, so a role change applies after a reload.
* A viewer's browser holds the full dataset (that is what lets them search and open details). Do not give viewer access to anyone who should not see habitation-level data.

## Tabs and the workbook format (updated December 2026)

The workbook now has **Summary**, **Master - Final** (one row per habitation, all questions), **Top 30 Habitations**
(the target list with a 1/0 mark per section and a Task Status column) and a hidden **Master Old** (ignored).
Separate sheets for the four sections are no longer needed (if they are present, they are still read).

| Tab | What it shows |
|---|---|
| Overview | Progress by constituency, forms received, per-day chart, **section completion by constituency** |
| Master – Final | One row per habitation (filters, full record on click) |
| Caste Demographics | Caste groups and how they lean, caste mix by constituency, per-habitation caste table |
| Political Parties | Lean estimate, position recorded for each party, BJP / INC / JD(S) / other-party table |
| Hotspots & Influencers | What was recorded (temples, festivals, media, NGOs...), table, influential contacts |
| CPS & Admin Issues | Population and taluks, issue themes, issues as reported with local body and political scenario |
| Data quality | Fixes applied and items to fix at source |

Old links (`#habs`, `#politics`, `#issues`, `#people`) still open the matching new tab.

**How completion is counted.** Each section's completion comes from the 1/0 marks in the Top 30 sheet (Task Status is derived from them
as before). Master - Final is used for the content. Where the two disagree the dashboard shows both and lists it under Data quality:
*Marked complete, no Master row* (warning), *marked complete but the section is empty in Master* and *data in Master but not marked
complete* (notes).

## Layout and interactions (updated December 2026)

* **Left sidebar.** The presentable tabs (Overview, Master – Final and the four survey sections) are at the top. **Data quality** is kept
  apart, at the bottom left, with the number of items still to fix; it is not part of the presentable views.
* **Filters that apply to every tab.** The bar under the title filters by constituency, estimated lean and caste. The count shows how many
  habitations are in view; *Clear filters* resets them (and any search boxes).
* **Everything clickable.** Key-insight cards on Overview, KPI cards, the forms-received rows, constituency and caste bars, heat-map cells and
  the per-day chart all open the matching view with the right filter applied. Select a day in the chart to list the habitations that came in.
* Data quality, the habitation drawer, the upload history and the cleaned Excel always use the whole upload, whatever the filters say.
