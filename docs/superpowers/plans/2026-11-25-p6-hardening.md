# P6 Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** make the pilot safe to start: prove the guarantees with tests, close the deferred
minors that a pilot user would hit, measure the pilot targets, and write the go-live runbook
that the team runs.

**Spec:**
- `docs/05-pilot-plan.md`: the P6 row and §5, "How we judge the pilot"
- `docs/02-architecture.md`: Never-delete guarantees
- `docs/03-decisions.md` D-18, D-20

## Global Constraints

- **No new production behaviour** except the deferred-minor fixes listed in Task 5 and the
  pilot-measures report in Task 4.
- **Things the user does, not me:**
  - deploys
  - the staging rehearsal with `MAIL_MODE=redirect`
  - the backup/restore drill against a hosted database
  - installing Playwright browsers

  The runbook in Task 6 writes these down as steps. The browser smoke test uses the
  `puppeteer-core` and Chrome that are already here.

## Review Focus

1. **A table that holds history but has no never-delete trigger:** the Task 1 sweep lists every
   table and fails on a gap.
2. **A role reaching an endpoint it shouldn't:** the Task 2 matrix covers every role on every
   write route.
3. **The 4 flow branches end in the right stage, with the right stage history and no orphan
   reservations:** Task 3.

---

### Task 1: Never-delete sweep
- **One int test.** It reads every table in `public`, minus a short allow-list of tables whose
  rows may be deleted: RefreshToken, PasswordResetToken, RateLimitBucket, Setting, IdCounter,
  Notification, UserPermission, EmailDispatch, Attachment, Category and Department. Every
  table not on the list must have a BEFORE DELETE trigger (read from `pg_trigger`).
- **It also checks** the closed-row guards: a closed RequisitionStageEntry and a closed
  AssetAssignment can't be updated.

### Task 2: Permission sweep
- **One int test.** It creates one user per role and signs an access token for each, then
  sends each write route (POST/PATCH/PUT) and each restricted GET through the real app
  (supertest).
- **What it asserts:** the request is 403 when the role's default permissions lack the route's
  key, and not 403 otherwise. The matrix is generated from a route table in the test
  (`[method, path, key]`).

### Task 3: Full flow tests (4 branches)
- **From store:** request → department check → IT decision from store → handover →
  acknowledge → CLOSED.
- **Purchase, happy path:** quotes → approval → PO → send → receive all → QC pass all →
  handover → CLOSED.
- **Purchase with a QC fail:** a fail → a replacement delivery → a pass → CLOSED. The PO ends
  RECEIVED.
- **Stops:**
  - a department rejection, with its reason
  - an IT Manager cancel after the PO was sent (Procurement notified, the PO stays SENT)
  - the requester leaving mid-flow (cancelled "requester left", reservations released)
- **Each branch asserts** that the stage history is gap-free (each entry's `leftAt` equals the
  next entry's `enteredAt`) and that there are no reservations on closed or cancelled
  requisitions.

### Task 4: Pilot measures report (05 §5)
- **Report key:** `pilot`, for `report.view`. The rows:
  - requisitions submitted in the app
  - requisitions closed
  - the share with a current holder visible (100% by construction: an open stage entry)
  - items handed over without a QC pass or a tag (counted from data; it should be 0)
  - OCR field accuracy: for each GRN with an OcrResult, compare the extracted `invoiceNo`,
    `invoiceDate`, `total` and `serials` with what was saved
  - POs emailed twice without a deliberate resend (count of SEND dispatches per PO > 1)
- **Tests:** the OCR accuracy maths on two GRNs, and the double-send count.

### Task 5: Deferred minors that pilot users would hit (test-first, each)
1. **Sign-in "Request failed" on a 5xx:** say "The server didn't answer. Try again in a moment."
2. **Acknowledge** and its audit row go in one transaction.
3. **The trigger** freezes `issueNote` and `requisitionId` on an open assignment.
4. **`activeUser`** takes `FOR SHARE` on the user row. The leaver flow re-reads each assignment
   after locking the asset and skips any that are already closed.
5. **Warranty reminder keys** include the warranty end date, so a corrected warranty gets
   reminders again.
6. **A serial correction** also updates the linked ReceivedUnit's serial and key.
7. **Phones:** the quotation table scrolls sideways (P2 minor). Stack it as cards below the
   `sm` breakpoint.

### Task 6: Browser smoke script and go-live runbook
- **`scripts/smoke.mjs`:**
  - Uses `puppeteer-core` with `CHROME_EXECUTABLE_PATH`.
  - Signs in as each demo role against a running local or staging app.
  - Visits each nav page.
  - Fails on any console error, any 5xx, or any page left showing "could not load".
- **`docs/06-go-live-runbook.md`**, in order:
  1. environment variables and secrets
  2. `prisma migrate deploy`
  3. Vercel crons and `CRON_SECRET`
  4. Cloudinary, SMTP and `MAIL_MODE` (redirect for the rehearsal, then live)
  5. letterhead and settings
  6. the import order: staff, then vendors, then items
  7. switching `import.run` off after go-live week
  8. copying Tesseract `eng.traineddata.gz` into `client/public/tessdata` (the user approves
     the download)
  9. the backup/restore drill commands (`pg_dump` / `pg_restore` to a scratch database, then a
     row-count check)
  10. the day-1 checklist

### Task 7: Phase check and final review
