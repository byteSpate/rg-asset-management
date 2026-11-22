# Runbook — deploying Rising Group Assets (pilot)

Hosting: Vercel (two projects) + Supabase Postgres (Singapore) + Cloudinary + an SMTP mailbox (D-30, D-31).
Nothing here creates accounts or enters secrets automatically. A Bytespate admin does the one-time setup.

## One-time setup

1. **Vercel team on Pro.** Hobby is for non-commercial use only, and its cron only promises "within the hour".
2. **Project `rg-assets-api`**: root directory `server/`, framework "Express" (zero-config), region `sin1`.
   Git auto-deploy for `main` is off in `server/vercel.json`. Production deploys come from CI, after migrations.
3. **Project `rg-assets-web`**: root directory `client/`, framework Next.js, region `sin1`.
   Turn off its production auto-deploy too: Settings → Git → Ignored Build Step for `main`, or the
   same `git.deploymentEnabled` setting in a `client/vercel.json`.
4. **Supabase**: `rg-assets-staging` and `rg-assets-prod`, both in Singapore. Enable PITR on prod.
   - The running app uses `DATABASE_URL` = the **transaction pooler** URL (port 6543, `?pgbouncer=true`).
   - Migrations use `DIRECT_URL` = the direct URL (port 5432). Only CI and you use it.
5. **Cloudinary**: an account. Note the cloud name, API key and API secret.
6. **SMTP**: a sender on Rising's domain if possible, with SPF/DKIM set up.
7. **GitHub secrets** (repo → Settings → Secrets → Actions):
   `STAGING_DIRECT_URL`, `PROD_DIRECT_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_API`, `VERCEL_PROJECT_ID_WEB`.
   Make `production` a protected GitHub environment if you want a manual approval before each release.

## Environment variables

| Variable | API Preview (staging) | API Production | Notes |
|---|---|---|---|
| `DATABASE_URL` | staging pooler URL | prod pooler URL | used by the running app |
| `DIRECT_URL` | staging direct URL | prod direct URL | migrations only |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | random, at least 32 characters | different random values, at least 32 characters | never share them between environments |
| `CLIENT_ORIGIN`, `APP_URL` | the web preview URL | `https://assets.<domain>` | used for links in emails |
| `MAIL_MODE` | `redirect` | `log` until go-live, then `live` | D-24 |
| `MAIL_REDIRECT_TO` | internal QA inbox | — | required for redirect |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | set | set | |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | set | set | |
| `CRON_SECRET` | — (Vercel runs cron in production only) | random, at least 32 characters | Vercel sends it as `Authorization: Bearer` |
| `API_DOCS` | `on` | unset (off) | Swagger at `/api/docs` |

Web project: set `API_ORIGIN` to the API project's URL. For previews, use the API preview URL for
that branch, or a stable staging API URL.

## First deploy

1. **Open a PR.** CI runs the tests and Vercel builds the previews. To put a branch on staging, push
   it to the `staging` branch, or run the workflow by hand (Actions → CI → Run workflow). The
   `migrate-staging` job then applies its migrations. Staging is shared, so it is never migrated
   from ordinary PRs.
2. **Seed staging once**, from your machine:
   `cd server && DATABASE_URL=<staging direct> SEED_ADMIN_EMAIL=… SEED_ADMIN_NAME=… SEED_ADMIN_ID_CODE=… SEED_DEPARTMENTS="IT:Information Technology,…" npm run seed`
   It prints the admin's temporary password once.
3. **Smoke-test the preview:**
   - Sign in → forced password change → the home page shows the setup items.
   - `GET /api/health/pdf`, signed in as admin, downloads the letterhead PDF. This proves Chromium
     runs inside the function.
   - An invite email arrives at `MAIL_REDIRECT_TO`, with subject `[to: …]`.
   - `POST /api/uploads/sign`, then a 6–10 MB phone photo uploads straight to Cloudinary.
   - `curl -H "Authorization: Bearer $CRON_SECRET" <api>/api/jobs/heartbeat` → 200.
   - `/api/docs` renders.
   - **Check the client IP the API sees** (review #5). Sign in once, then look at the newest
     `RefreshToken.ipAddress` in staging. It should be your own public IP. If every sign-in shows
     the same Vercel address, the login rate limit is shared by everyone. Then switch the limiter
     key to the `x-vercel-forwarded-for` / `x-real-ip` header before go-live.
   - **Cloudinary upload size cap** (review #6): create an upload preset with `max_file_size`
     around 15 MB, and add it to the signed parameters before go-live. The file types are already
     signed per kind.
4. **Merge to `main`.** The `release` job migrates prod, then deploys both projects. Seed prod the
   same way, once.
5. **The next day after 03:00 UTC** (09:00 Dhaka), check `jobs.lastHeartbeat` or the Vercel cron log.

## During the pilot

- **Migrations are forward-only and additive**: new tables or columns, nullable or with defaults.
  Never drop or rename anything during the pilot.
- **Rollback**: `vercel rollback <deployment>` for code. Data is never rolled back; a bad migration
  is fixed with a new forward migration.
- **History is never deleted** (D-18): the database refuses deletes on history tables. Corrections
  are recorded (D-28).
- **Hotfixes** go out outside working hours (Dhaka).
