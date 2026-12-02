# Post-deployment smoke test (about 10 minutes)

Run this once on the real Supabase project and Cloudflare site. It checks the things the automated tests could not:
the real Supabase Auth, Realtime and Storage. Use two different browsers (or one normal window and one private window)
and two accounts: an administrator and a viewer.

| # | Do this | You should see |
|---|---|---|
| 1 | Open the site in a private window | The sign-in form only; no tabs, no data |
| 2 | Sign in with a wrong password | "Email or password is incorrect." |
| 3 | Sign in as the administrator | Role chip *Administrator*; buttons *Upload history*, *Upload today's Excel*; empty-state message if nothing was uploaded |
| 4 | Upload a copy of the workbook with one sheet renamed or deleted | A list naming the missing sheet; nothing saved; *Upload history* shows no new row |
| 5 | Upload the real workbook | Progress steps run to *Upload complete*; the six tabs fill in; header shows file name, upload time, latest data date |
| 6 | Supabase → Table Editor | `uploads` has 1 row `published`; `datasets` has 1 row; `app_state.version` = 1; Storage → `workbooks` holds the original file |
| 7 | Reload the page | Same data without uploading again |
| 8 | In a second browser, sign in as a viewer | Same numbers; no upload, download or history buttons |
| 9 | Keep the viewer's page open. As administrator upload the next day's workbook (or the same file again) | Within a few seconds (at most about a minute) the viewer's page shows *"New data was uploaded…"* and the new latest date. **This is the Realtime check.** If it only updates after about 60 s, Realtime is not delivering and the polling fallback is doing the work; see below |
| 10 | As administrator click *Download cleaned Excel* | A `.xlsx` with sheets Cleaned Master, Coverage Tracker, Influencers, Data Quality Log; Kannada text intact |
| 11 | *Upload history* | One row per attempt with ID, file, user, time, records, status |
| 12 | Sign in as a user who has no role yet | "Waiting for access" |
| 13 | On the sign-in form, *Forgot password?* with your email | A reset email arrives; the link opens the site on "Set a new password" |

If step 9 is slow: Supabase → **Database → Publications**, confirm `app_state` is under `supabase_realtime`
(re-run the last block of `schema.sql` if not), and confirm **Realtime** is not disabled for the project.

If step 5 fails with a permission message: the signed-in user is not an administrator. Run
`select public.grant_role('email', 'admin');` and reload.
