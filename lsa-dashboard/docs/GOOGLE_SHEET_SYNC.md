# Google Sheet -> dashboard, on demand

An administrator presses **Sync Google Sheet** in the dashboard whenever the Sheet has been updated (for example two or three times a day).
About a minute later the new data is live. Nothing runs on a schedule, so it uses almost none of GitHub's free minutes and nothing on Cloudflare's paid plan.
The **Upload today's Excel** button keeps working as before.

```
[Sync Google Sheet] -> Cloudflare /api/sync (administrators only) -> starts the GitHub Actions workflow
   -> reads the Google Sheet through a service account -> same cleaning code as an upload -> Supabase -> dashboard refreshes
```

* The same Sheet the team already fills in. It needs the same tabs and column headings as the Excel workbook (Master, Top 30 Habitations, Caste Demographics & Dynamics, Political Parties, Hotspot & Influencer Details, CPS & Admin Issues).
* A button press always publishes the Sheet as it is at that moment.
* If the Sheet breaks the format, nothing is published and the previous data stays live. The dashboard shows what is wrong, and **Upload history** has a failed row.
* No Google key or database master key is ever in the website. Google's key lives only in GitHub secrets. GitHub's token lives only in a Cloudflare secret. The database login used by the job is a normal administrator account.
* You can also start it without the dashboard: GitHub > Actions > Sync Google Sheet > Run workflow.

## One-time set-up

### 1. Google: a service account that may read the Sheet
1. <https://console.cloud.google.com> (organisation account) > create a project, for example `lsa-dashboard`.
2. **APIs & Services > Library** > **Google Drive API** > **Enable**.
3. **IAM & Admin > Service Accounts > Create service account** (`lsa-sheet-reader`, no roles). Open it > **Keys > Add key > Create new key > JSON**. Keep the downloaded file private.
4. Copy the service account's e-mail address (`...@...iam.gserviceaccount.com`). Share the Google Sheet with it as **Viewer**.
5. Sheet ID: in the address `https://docs.google.com/spreadsheets/d/<ID>/edit` it is the text between `/d/` and `/edit`.

### 2. Supabase: the sync login
1. **Authentication > Users > Add user > Create new user** with an e-mail you control and a long random password. Tick **Auto Confirm User**.
2. SQL Editor: `select public.grant_role('that-email', 'admin');`

### 3. GitHub: the job
1. Repository **Settings > Secrets and variables > Actions**, add six secrets: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GOOGLE_SERVICE_ACCOUNT` (the whole contents of the JSON file), `GOOGLE_SHEET_ID`, `SYNC_EMAIL`, `SYNC_PASSWORD`.
2. `.github/workflows/sheet-sync.yml` is in the repository root. If the project sits in a sub-folder (for example `lsa-dashboard`), keep the `working-directory: lsa-dashboard` lines; if the project is at the top of the repository, delete those three lines.
3. Test once: **Actions > Sync Google Sheet > Run workflow**. A green run ending in "Published N habitations" means Google, Supabase and the secrets are right.

### 4. The dashboard button
1. GitHub > your profile picture > **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
   * Name `lsa-dashboard-sync`; Expiration: 1 year (put a reminder in your calendar to renew it).
   * **Repository access: Only select repositories** > this repository.
   * **Permissions > Repository permissions > Actions: Read and write.** Nothing else.
   * Generate, and copy the token (it starts with `github_pat_`). It is shown once.
2. Cloudflare > Workers & Pages > the project > **Settings > Variables and secrets > Add**:
   * `GITHUB_TOKEN`, type **Secret**: the token
   * `GITHUB_REPO`, type **Text**: `owner/name`, for example `karthickravi10/KA-LSA-Dashboard`
   * optional: `GITHUB_REF` (branch, default `main`), `GITHUB_WORKFLOW` (default `sheet-sync.yml`)
3. Deploy the new version (commit to GitHub, or Deployments > Retry). Sign in as an administrator: **Sync Google Sheet** appears next to *Upload today's Excel*. Until both settings exist the button is hidden.

## Daily use
1. Update the Sheet. Google saves it by itself.
2. In the dashboard press **Sync Google Sheet**. The button shows "Syncing... about 1 min".
3. When it finishes the dashboard reloads with the new data and shows "Google Sheet synced: N habitations, data through ...". Other people who have the dashboard open get the new data by themselves.
4. If it fails, a window explains why and links to the job log. The previous data stays live.

## Messages
* *Not set up: GITHUB_TOKEN, GITHUB_REPO*: the Cloudflare settings in step 4 are missing (the button is hidden in that case).
* *GitHub refused the token*: the token expired, belongs to another repository, or lacks "Actions: Read and write".
* *GitHub could not find the repository or the workflow*: check `GITHUB_REPO`, and that `.github/workflows/sheet-sync.yml` is on the branch.
* *A sync is already running*: wait a minute; only one runs at a time.
* In the job log (GitHub > Actions):
  * *Not configured. Missing: ...*: a GitHub secret is missing or misspelled.
  * *cannot open this Google Sheet*: the Sheet is not shared with the service account, or the Sheet ID is wrong.
  * *Google refused the service account*: the Drive API is not enabled or the key is wrong.
  * *sync login could not sign in* / *not an Administrator*: step 2.
  * *Sheet not found / column missing*: a tab or heading in the Sheet was renamed.

## Running it from a computer
```
SUPABASE_URL=... SUPABASE_ANON_KEY=... GOOGLE_SERVICE_ACCOUNT="$(cat key.json)" GOOGLE_SHEET_ID=... SYNC_EMAIL=... SYNC_PASSWORD=... FORCE=1 node scripts/sync-sheet.mjs
```
