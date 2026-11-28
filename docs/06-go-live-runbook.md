# 06 — Go-live runbook (pilot)

These are the steps the team runs, in order, to take the app from this repository to Rising's pilot.
Each step says who does it and how to check it worked. Nothing here deletes data (D-18).

## 0. Before anything

| Check | How |
|---|---|
| All tests pass | `cd server && npm test && npm run test:int`, then `cd client && npm test` |
| Branches merged | Merge `p1-requisitions` → … → `p6-hardening` into `main` in order. Each branch is stacked on the one before it. |
| How it deploys | Vercel deploys both projects from `main` through its Git integration. After the tests pass, CI's `release` job migrates the production database (secret `PROD_DIRECT_URL` in the GitHub `production` environment). Crons run only on the production deployment. |
| The client has signed off the defaults | §8 open points: approvers, the warranty days, the tag and ID formats, the stuck threshold |

## 1. Hosting (Bytespate)

Two Vercel projects, both in region `sin1`. A Postgres database in the same region (Neon or Supabase, Singapore).

**API project (`server/`):** environment variables

| Variable | Value |
|---|---|
| `DATABASE_URL` | pooled connection string |
| `DIRECT_URL` | direct (non-pooled) connection string, used for migrations |
| `APP_URL` | the client's public URL, e.g. `https://assets.risinggroup.com.bd` |
| `CLIENT_ORIGIN`, `CORS_ORIGINS` | the same URL |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | two different random 64-character strings |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | Rising's Cloudinary. Uploads are of the `authenticated` type. |
| `SMTP_HOST` / `_PORT` / `_USER` / `_PASS`, `EMAIL_FROM` | Rising's mail server, or the sending service |
| `MAIL_MODE` | `redirect` for the rehearsal (§3), then `live` |
| `MAIL_REDIRECT_TO` | the rehearsal inbox (only with `redirect`) |
| `CRON_SECRET` | a random string. Vercel sends it to the cron routes. |
| `API_DOCS` | unset (the docs at `/api/docs` are switched off in production) |

**Client project (`client/`):** set `API_ORIGIN` to the API project's URL. The client forwards `/api/*` there, so the refresh cookie stays first-party.

**Crons:** `server/vercel.json` already lists them. Vercel runs them on the production deployment.

| Job | Schedule (UTC) | What it does |
|---|---|---|
| `heartbeat` | 03:00 daily | Records that cron runs. The Settings health check warns if this goes stale. |
| `warranty-reminders` | 03:05 daily | Reminders 30 and 7 days before a warranty ends |
| `useful-life-ending` | 03:10 daily | Items reaching the end of their useful life within 30 days |
| `stuck-digest` | 03:15 daily | Requisitions stuck past the threshold, to Management |
| `management-digest` | 03:20 Sundays | Weekly counts, to Management |

Check: open `/api/jobs/heartbeat` with `Authorization: Bearer $CRON_SECRET`. It returns a summary.

## 2. Database

```bash
cd server && DATABASE_URL=$DIRECT_URL npx prisma migrate deploy
```

This applies migrations `0001_init` to `0009_never_delete_people_files`. They create the never-delete triggers. `src/test/hardening/never-delete.int.test.ts` is the guarantee that every history table has one.

Check: `select count(*) from "_prisma_migrations"` returns 9.

Then create the departments, the default categories and the first System Administrator. It is safe to run again: nothing is created twice, and an existing admin's password is never reset.

```bash
cd server && DATABASE_URL=$DIRECT_URL SEED_DEPARTMENTS="IT:Information Technology,HR:Human Resources,…" \
  SEED_ADMIN_EMAIL=… SEED_ADMIN_NAME="…" SEED_ADMIN_ID_CODE=… npm run seed
```

It prints a temporary password once. The admin changes it at first sign-in.

## 3. Rehearsal on staging (`MAIL_MODE=redirect`)

Every email goes to `MAIL_REDIRECT_TO`. The subject shows who it would have gone to.

1. Import a copy of the staff file and do two or three items (§5).
2. Run one requisition through each flow branch:
   - from the store
   - a purchase
   - a purchase with a QC fail and a replacement
   - a rejection
3. Check the rehearsal inbox: there should be one PO email, CC'd to Procurement, with the PDF attached.
4. Run the smoke test against staging:

   ```bash
   CHROME_EXECUTABLE_PATH=… SMOKE_URL=https://staging… SMOKE_EMAILS=a@…,b@… SMOKE_PASSWORD=… node scripts/smoke.mjs
   ```

   Use rehearsal accounts, one per role, that have already signed in once and share a password. The demo seed refuses any database that isn't `*_test` or `*_local`, so demo users never reach staging or the pilot.
5. Open the Pilot measures report. Everything reads 0 or "—" except what you just did.

## 4. Settings (System Administrator, in the app)

- **Settings:**
  - the warranty reminder days and recipients
  - the stuck threshold
  - the tag and user-code prefixes (before any import)
  - the PO delivery address
- **Categories:** check the six defaults. Fill in the useful life and warranty defaults, and each category's QC checklist.
- **Departments:** add any that `SEED_DEPARTMENTS` (§2) didn't create. Each one needs a reviewer, or HR covers it (D-05). The Settings health check lists the gaps.

## 5. Go-live imports (go-live week only)

Do them in this order, because each one refers to the one before. Each file is checked first. Nothing is saved until you press Import, and then either every row is saved or none is.

1. **Staff:** Users → Import staff. Then send invites in batches of 25.
2. **Vendors:** Go-live import → Vendors.
3. **Existing items:** Go-live import → Existing items.
   - Each file holds at most 500 rows; split larger registers.
   - Holders are matched by ID Code, and their items are recorded as already confirmed.

Afterwards, switch `import.run` off: Users → System Administrator → permissions. D-19 says imports stop after go-live week.

## 6. Invoice scanner language file (needs your OK to download)

Until this is done, the scanner loads its English language data from Tesseract's CDN on the first scan on each phone.

1. Download `eng.traineddata.gz` (tessdata_fast, about 2 MB) from the Tesseract project.
2. Put it in `client/public/tessdata/`.
3. Set `langPath: "/tessdata"` in `client/lib/ocr/run-ocr.ts`.
4. Redeploy the client.

## 7. Backup and restore drill (before day 1, then monthly)

```bash
# 1. Back up (custom format, compressed)
pg_dump "$DIRECT_URL" -Fc -f rg-assets-$(date +%F).dump

# 2. Restore into a scratch database, never the live one
createdb rg_assets_restore_check
pg_restore -d rg_assets_restore_check --no-owner rg-assets-$(date +%F).dump

# 3. Compare row counts on the history tables
for t in Requisition RequisitionStageEntry PurchaseOrder GoodsReceipt QcInspection Asset AssetAssignment AuditLog; do
  echo "$t $(psql "$DIRECT_URL" -Atc "select count(*) from \"$t\"") $(psql rg_assets_restore_check -Atc "select count(*) from \"$t\"")"
done
```

The two numbers on each line must match. Keep backups for the whole pilot. Turn on the provider's point-in-time recovery too.

## 8. Day 1 checklist

- [ ] Settings health shows no gaps. Every stage has at least two people who can act on it.
- [ ] `MAIL_MODE=live`. Send one test PO to a vendor address you control, and check it once.
- [ ] Heartbeat is less than 24 hours old.
- [ ] Training done (05 §3), and the quick guides linked.
- [ ] Paper requisitions already in progress finish on paper (D-29). They're not imported.
- [ ] The IT Manager knows the daily 15-minute check-in (05 §4).

## 9. During the pilot

- **If staging ran the P5 build's crons:** the reminder key changed in P6 (it now includes the warranty end date), so on the first run after upgrading, warranties already inside a reminder window are reminded once more. A fresh pilot database is unaffected.

- **Hotfixes** go out outside working hours, with migrations that only add.
- **Never delete a row** to fix a mistake. Use the corrections in the app:
  - correct a detail
  - correct a handover
  - send for a QC re-check
  - cancel with a reason
- **Weekly:** read the Pilot measures report. The OCR accuracy target is at least 60% of fields read correctly.
