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
├── wrangler.toml               Cloudflare Pages project settings
├── .env.example                the two variables to set
├── tests/                      test suites (see section 8)
└── docs/                       CHANGES_TO_ORIGINAL.md, SMOKE_TEST.md
```

## 2. Access levels

| | Administrator | Viewer | Pending (new account) |
|---|:--:|:--:|:--:|
| See all six tabs, charts, filters, habitation details | ✔ | ✔ | ✘ |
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

### B. Publish the site on Cloudflare Pages
Option 1, from Git (recommended: every change you push redeploys)
1. Put this folder in a GitHub/GitLab repository.
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**, choose the repository.
3. Build settings: **Framework preset** *None*; **Build command** `npm run build`; **Build output directory** `dist`.
4. **Environment variables** (add to both *Production* and *Preview*): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `NODE_VERSION` = `20`.
5. **Save and Deploy.** You get an address like `https://lsa-habitation-dashboard.pages.dev`. Put it into the Supabase **Site URL** (step A4). Optionally add your own domain under *Custom domains*.

Option 2, direct upload from your computer
```
cd lsa-dashboard
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_ANON_KEY=your-anon-key npm run build
npx wrangler pages deploy dist --project-name lsa-habitation-dashboard
```
(Windows PowerShell: set `$env:SUPABASE_URL=...` and `$env:SUPABASE_ANON_KEY=...` first.)

If you open the site and see **"Database not connected"**, the two variables were missing at build time. Set them and redeploy.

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
4. When it says **Upload complete**, all six tabs are filled in. Anyone who opens the link (and is allowed in) sees this data.

What happens if something is wrong: the window lists exactly what to fix (for example *Sheet not found: Political Parties*,
*Required column missing or renamed: Habitation*), nothing is saved, and the previous data stays live. If the database fails
part-way, the upload is marked **failed** in the history and the previous data stays live, because the switch to new data
happens in a single database transaction (`publish_upload`).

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
| Data pipeline (42 checks) | `npm test` | sheet detection, validation messages, Kannada text, dates, duplicate merge, spelling match, coverage across the four forms, AC totals, percentages, caste names, party lean, phones, themes, JSON round trip, cleaned-Excel export; run under several time zones |
| Database (55 checks) | `tests/sql/reset-db.sh` then `tests/sql/rls_test.sh` (needs a local Postgres) | roles, Row Level Security for anon / pending / viewer / admin, publish and rollback behaviour, retention, stale-upload cleanup, storage bucket policy |
| End to end (30 checks) | `tests/e2e/e2e.test.mjs` (needs Chrome and Postgres; see header of the file) | real Chrome → real supabase-js → real Postgres schema: sign-in, upload, all six tabs, Kannada rendering, second browser as viewer, permissions, refresh after new upload, failed-upload safety, download, CSP |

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
