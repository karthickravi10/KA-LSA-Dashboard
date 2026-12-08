# Live data from the Google Sheet

The dashboard can read the field team's Google Sheet by itself, every 30 minutes (GitHub Actions) or 15 minutes (Worker), and publish it exactly as if an administrator had uploaded the Excel.
The manual **Upload today's Excel** button keeps working; use it whenever you like.

```
Google Sheet ──(shared as Viewer with a service account)──▶ sync job ──▶ same cleaning code as an upload ──▶ Supabase ──▶ dashboard
```

* It is the **same Sheet** the team already fills in. No second sheet, no copy, nothing to maintain.
* The Sheet must have the same tabs and column headings as the Excel workbook you upload today (Master, Top 30 Habitations, Caste Demographics & Dynamics, Political Parties, Hotspot & Influencer Details, CPS & Admin Issues). Extra tabs such as "Copy of Master" are ignored, as before.
* Nothing is published unless the Sheet passes the same checks as an upload. If someone breaks a heading, the dashboard keeps showing the previous data, and **Upload history** shows a failed row saying what to fix.
* If the Sheet has not been edited since the last sync, the job stops after one small Google call. Nothing is downloaded or published.
* Safety: the site never gets a Google key or a database master key. The job signs in to Supabase as one dedicated **administrator account** and uses the normal database rules. Remove its access at any time with `select public.grant_role('sync@your-org.org','pending');`.

## One-time set-up (about 20 minutes)

### 1. Google: a service account that may read the Sheet
1. Open <https://console.cloud.google.com> with the organisation account → create a project (for example `lsa-dashboard`).
2. **APIs & Services → Library →** search **Google Drive API → Enable**.
3. **IAM & Admin → Service Accounts → Create service account** (name `lsa-sheet-reader`; no roles needed). Open it → **Keys → Add key → Create new key → JSON**. A `.json` file downloads. Treat it like a password.
4. Copy the service account's e-mail address (it looks like `lsa-sheet-reader@lsa-dashboard.iam.gserviceaccount.com`).
5. Open the Google Sheet → **Share** → paste that e-mail → role **Viewer** → untick "Notify" → Share.
6. Note the **Sheet ID**: in the Sheet's address `https://docs.google.com/spreadsheets/d/<THIS PART>/edit` it is the long text between `/d/` and `/edit`.

If your Workspace blocks this: key creation can be disabled by an organisation policy (`iam.disableServiceAccountKeyCreation`), and Drive sharing outside the domain can be restricted. Ask the Workspace administrator to allow it for this project, or to allow sharing with `iam.gserviceaccount.com`. If they will not, use the Apps Script alternative described in the earlier discussion.

### 2. Supabase: the sync login
1. **Authentication → Users → Add user → Create new user**: an e-mail you control (for example `lsa-sync@your-org.org`), a long random password, tick **Auto Confirm User**.
2. **SQL Editor**, run (with that e-mail): `select public.grant_role('lsa-sync@your-org.org', 'admin');`

### 3. Choose where the job runs

| | A. Cloudflare Worker | B. GitHub Actions |
|---|---|---|
| Cost | needs **Workers Paid** (about US$5 a month): reading the workbook uses about 1 second of CPU, the free plan allows 10 ms | free |
| "Sync Google Sheet" button in the dashboard | yes | no (use *Actions → Sync Google Sheet → Run workflow*) |
| Runs | every 15 minutes | every 30 minutes (GitHub may start it a few minutes late) |

You can use only one. Do not set both up.

#### A. Cloudflare Worker (files are in `src/`; `wrangler.toml` ships WITHOUT it, so first put the Worker lines back as described in its comments)
0. Edit `wrangler.toml`: add `main = "src/worker.js"` and `compatibility_flags = ["nodejs_compat"]` at the top, `binding = "ASSETS"` and `run_worker_first = ["/api/*"]` under `[assets]`, and a `[triggers]` section with `crons = ["*/15 * * * *"]`.
1. Cloudflare → Workers & Pages → your project → **Settings → Variables and secrets** (the *runtime* ones, not the build ones) → add:
   * `GOOGLE_SERVICE_ACCOUNT` (type **Secret**): paste the **whole contents** of the downloaded `.json` file
   * `GOOGLE_SHEET_ID` (Text): the Sheet ID
   * `SYNC_EMAIL` (Text): the sync e-mail from step 2
   * `SYNC_PASSWORD` (**Secret**): its password
2. Deploy again (push to GitHub, or *Deployments → Retry*). The schedule starts by itself.
3. Sign in as an administrator: a **Sync Google Sheet** button appears next to *Upload today's Excel*. It only appears once the four settings above are in place.

#### B. GitHub Actions (free): `.github/workflows/sheet-sync.yml`
1. Nothing to change in `wrangler.toml`: it ships without the Worker.
2. GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**, add all six:
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` (the same two values the site is built with), `GOOGLE_SERVICE_ACCOUNT`, `GOOGLE_SHEET_ID`, `SYNC_EMAIL`, `SYNC_PASSWORD`.
3. **Actions → Sync Google Sheet → Run workflow** once to test. A green run with "Published N habitations" means it works. A red run shows the reason, and GitHub e-mails the repository owner.

GitHub notes: a private repository gets 2,000 free Actions minutes a month; one run takes about a minute, so every 30 minutes (about 1,440 minutes) fits. GitHub switches scheduled workflows off after 60 days without any commit in the repository: open **Actions** and press **Enable workflow** if that ever happens.

## Reading the results
* **Header / data through** shows `Google Sheet: <Sheet name>` as the source after a sync.
* **Upload history** lists every sync (and every failed one) with the sync login's e-mail.
* The first run after set-up always publishes. Later runs publish only when the Sheet changed.
* Common messages:
  * *cannot open this Google Sheet*: the Sheet is not shared with the service account e-mail, or the Sheet ID is wrong.
  * *Google refused the service account*: the Drive API is not enabled, or the key was deleted.
  * *sync login could not sign in*: wrong `SYNC_EMAIL` / `SYNC_PASSWORD`, or the user is not confirmed.
  * *sync login is not an Administrator*: run the `grant_role` line from step 2.
  * *Sheet not found / column missing*: someone renamed a tab or heading in the Sheet.
* Google can export a Sheet of up to 10 MB. The present data is about 0.5 MB.

## Running it by hand
```
SUPABASE_URL=… SUPABASE_ANON_KEY=… GOOGLE_SERVICE_ACCOUNT="$(cat key.json)" GOOGLE_SHEET_ID=… SYNC_EMAIL=… SYNC_PASSWORD=… FORCE=1 node scripts/sync-sheet.mjs
```
