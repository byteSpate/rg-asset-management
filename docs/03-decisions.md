# 03 — Decisions

Status: draft for approval · 2026-11-22

Each entry: **decision**, why, what we rejected. **Who decided** is one of:
- **user**: you decided it in conversation.
- **ours**: Bytespate decided it as a sensible default. Change it freely.
- **client-confirm**: a default we ship, which Rising Group must confirm in pilot week 1.
  Almost all of these are Settings, so changing them needs no deploy.

## Confirmed by the user on 2026-11-22

The open points from 00-drift §5 were answered. Where an entry below still says
"client-confirm", this list overrides it:

| Point | Answer | Entry |
|---|---|---|
| Invoice scanning | **Tesseract.js**, not a cloud AI service | D-11 (rewritten) |
| Repairs | Not in the pilot | D-25 |
| Useful life | Time left only, no money value | D-10 |
| Item scope | **IT and non-IT items** | D-25 (rewritten) |
| Who approves the chosen quotation | IT Manager | D-06 |
| Price limit for extra approval | None in the pilot | D-06 |
| Who approves the PO before it's emailed | IT Manager | D-06 |
| Currency | BDT only | D-12 |
| Where users come from | Managed in this app: a one-time Excel import **plus** normal one-by-one user creation | D-16 |
| ID Code | Rising's existing staff ID, generated only if left blank | D-15 |
| Asset Tag | `RG-AST-00001`, one running number | D-14 |
| Warranty reminders | 30 and 7 days before, to the IT Manager and IT Officer | D-22 |
| Requisition form fields | The default set | D-08 |
| Access control | One role per person, plus per-user grants and removals | D-17 |

Still for Rising Group to confirm in pilot week 1:
- the department check rule (D-05)
- the stuck threshold (D-23)
- the letter layout/letterhead

---

## Approach and stack

**D-01 · New standalone app. Copy the HRMS code that matches the SRS; build the rest from the SRS.** (user)
The SRS is the priority. HRMS supplies proven code where the two overlap.
Rejected:
- Fork all of HRMS and strip it. The asset module is wired into Employee, payroll, settlement and
  the ledger, and its 5 HR roles run through every screen.
- Run as a module inside HRMS. That isn't standalone, and it would mean changing HRMS.

**D-02 · Same stack as HRMS:** Express 5 + Prisma 7 + PostgreSQL / Next.js 16 + React 19, two
packages. (ours)
Copied code works as is, and the team already knows it.
Rejected: a single Next.js full-stack app. That would mean rewriting every HRMS service we copy.

**D-03 · HR-MNG-V1 is read-only for this project.** (ours)
Code is copied out, never changed in place. There's no shared package and no runtime link.
Bug fixes we make to copied code are noted in 04-hrms-reuse-map, so HRMS can pick them up later if
it wants.

## Workflow

**D-04 · Requisition stages are stored, and the stage history table is the source of truth for
"who holds it, and for how many days".** (ours)
HRMS works its request stage out from other data (`asset.stage.ts`). The SRS, though, needs the
*time spent with each holder*, which only a history can answer.
So `Requisition.stage` is a cached copy, and `RequisitionStageEntry` is append-only, with one open
row at a time.

**D-05 · Department check: any one HR/Department user in the requester's department decides.**
(client-confirm)
Nobody may approve their own requisition. It falls back to HR reviewers in two cases:
- the department has no reviewer
- the requester is the only reviewer

HR reviewers are users with the `requisition.dept_review_any` permission, who can review any
department. If there is nobody at all, the requisition can't be submitted, and Settings warns the
admin.

**D-06 · Approvals after the department check:**
- the IT Manager approves the requisition (SRS)
- the IT Manager approves the chosen quotation ("best offer is chosen and approved", but the SRS
  doesn't say by whom)
- the IT Manager approves the PO

(client-confirm)
These are permission keys (`quotation.approve`, `po.approve`), so giving them to Management or
Finance instead is a settings change. There is no price threshold in the pilot; ask whether they want one.

**D-07 · One requisition = one item type × quantity.** (ours)
This keeps the store-skip decision, the PO, the QC and the handover simple: it's all one thing.
An employee who needs a laptop and a monitor writes two requisitions, which is also how the letter
reads naturally. The PO table still has lines, so several items per PO can come later without a
migration.

**From store is all or nothing.** If only part of the quantity is in store, the whole quantity is
bought. The alternative is for the IT Manager to ask the employee to split the requisition. A mixed
"part from store, part bought" requisition would need a sub-request model, so it is left out of the
pilot.

Partial *deliveries* are supported. QC works unit by unit as units arrive
(02-architecture §4).

**D-08 · Requisition form fields (default):** (client-confirm)
- requester, ID Code, department and designation (filled in automatically)
- date
- item category
- quantity
- specification
- purpose / justification
- urgency (Normal/Urgent)
- needed-by date (optional)
- "replaces item" tag (optional)

The letter is A4 on Rising Group letterhead: reference no., date, To: IT Manager, Subject:
"Requisition for <item>", body built from the fields, the requester's name block, and an approval
trail block (department, IT Manager, with dates).
The letter template is versioned (`letterVersion`), so old letters keep printing the way they were
first issued.
The fields are fixed columns, and the letter is a code template. Changing either is a **small
release**, not a setting. Rejected: a form builder the admin configures, which is much more to
build for a one-month pilot.

**D-09 · Fulfil-from-store is the IT Manager's choice at decision time.** (ours)
The IT Manager picks specific IN_STORE units, which become RESERVED. Then the requisition goes
straight to the IT Officer. When nothing matching is in store, the option is disabled.

**D-10 · Useful life shows time left only, with no money value.** (client-confirm, SRS §8)
Depreciation is parked, but HRMS `depreciation.compute.ts` is pure and can be brought back.
The category gives a default. The IT Manager confirms or overrides it per item, and items waiting
for confirmation show on their dashboard.

**D-11 · Invoice scanning uses Tesseract.js, running in the Store Officer's browser.** (user chose
Tesseract.js; running it in the browser is our call)
- **Why the browser.** It runs on the phone or PC doing the receiving. That means no Vercel
  time or memory limit, no server cost, and the image is never sent anywhere to be read. A server
  copy would put a WASM engine and its language data inside the 60 s / 2 GB function.
- **Languages.** `eng` + `ben` trained data, served from the client's own `public/` folder
  (no external CDN).
- **What it reads.** The PO already fixes the vendor, the items, the quantities and the prices.
  So the scanner only has to find:
  - invoice number
  - invoice date
  - invoice total
  - serial numbers

  These are pulled from the recognised text with rules (labels such as "Invoice No", "Date",
  "Total", "S/N" / "Serial", plus BDT amount patterns). The rules live in a pure, tested
  `parseInvoiceText(text, po)` function.
- **How the officer uses it.** The fields come pre-filled with a "check this" highlight next to
  the photo. Manual entry always works.
- **Records.** The recognised text and the parsed fields are saved as an `OcrResult`
  (`provider = "tesseract.js"`), so accuracy can be measured at the end of the pilot.
- **Target.** It is weaker than an AI reader on varied layouts. The pilot target is ≥ 60% of
  fields correct without editing (05 §5).

Rejected: a cloud AI reader (the user's choice), and Tesseract running on the server (Vercel
limits).

**D-12 · Single currency: BDT.** (client-confirm)
HRMS's multi-currency and FX freezing is dropped. If Rising imports in USD, we add it back.

**D-13 · An employee leaving triggers an automatic return.** (ours)
When an admin deactivates a user:
- every open assignment is closed with `returnReason = LEFT_COMPANY` and `conditionIn = UNKNOWN`
- each item is flagged `needsCheck`
- the IT Officer gets a "collect and inspect" task

This matches SRS §5 ("show as not given to anyone"), while staying honest that nobody has checked
the item yet. Rejected: HRMS's warn-only exit checklist. The SRS asks for the item to be returned.

Deactivating a user also:
- cancels their open requisitions with the note "requester left"
- releases any units reserved for them

It is **blocked** if the user is the only active holder of a permission some stage needs:
`requisition.it_decide`, `quotation.approve`, `po.approve`, `receiving.manage`, `qc.inspect`,
`assignment.manage`, or the last reviewer of a department with no HR fallback. The admin is told
who to give the permission to first.

## Identity and formats

**D-14 · Formats (all set in Settings):** (client-confirm)
- Asset Tag `RG-AST-00001` (one global series)
- Requisition `REQ-2026-0001`, PO `PO-2026-0001` and GRN `GRN-2026-0001` (numbering restarts each year)
- Vendor `V-0001`

Labels carry the tag in large text, the item name, and a QR code linking to the item page.

**D-15 · ID Code = Rising Group's existing staff ID, typed in by the admin, unique.** (client-confirm)
Rejected: a generated code, because staff already have one. The admin can also leave it blank,
in which case one is generated (`RG-U-0001`).

**D-16 · People are managed inside this app.** (user)
The System Administrator does a one-time bulk import of staff from Excel at go-live. After that,
users are created one by one in the app as people join. The Excel import is in P0, so it's
ready well before go-live. There is no sync with HRMS or Active Directory: that adds risk, and the SRS doesn't ask
for it. Leaving is handled by deactivation (D-13).

**D-17 · One primary role per user, plus per-user extra or removed permissions.** (ours)
This covers "Sys Admin sets what each person can see" and people who do more than one job.
Hard rule: `price.view` and `vendor.view` can never be given to EMPLOYEE (SRS §6.5).

## Data integrity

**D-18 · History can't be deleted, and this is enforced in the database.** (ours)
There are no delete routes, and Postgres triggers block DELETE on history tables and UPDATE on
closed history rows (02-architecture §3). Rejected: relying on the service code alone. The SRS
rule 10 is absolute, and a stray script shouldn't be able to break it.

**D-19 · Asset records are created only by a QC pass, or by the one-time go-live import.** (ours)
Imported items have `source = GO_LIVE_IMPORT`, can carry their current holder (the HRMS importer
already supports that), and are labelled "registered before the system" in their history.
The import permission is switched off after go-live week.

**D-20 · Price and vendor fields are left out of API responses, not hidden in the UI.** (ours, HRMS pattern)
Each serializer is tested per role.

**D-21 · Attachment URLs are checked against the owner record.** (ours)
This fixes HRMS EC-14, where any logged-in user with an attachment id could fetch it.
Invoices and quotations carry prices, so this matters here.

## Alerts and email

**D-22 · Warranty reminders go out 30 and 7 days before expiry, to the IT Manager and IT Officer,
in a daily 09:00 Dhaka email digest. In-app notices too.** (client-confirm, SRS §8)
Each threshold sends once per item.

**D-23 · "Stuck" threshold: 3 calendar days with one holder.** (client-confirm)
- it gets a ⚠ on the tracking board
- Management gets a daily 09:00 digest
- the holder gets a nudge

Calendar days, not working days, for the pilot. Working days need a holiday calendar, which is
out of scope.

**D-24 · Real emails to real vendors during the pilot.** (ours, and the client confirms vendor
email addresses at go-live)
`MAIL_MODE=redirect` on staging (Vercel Preview) sends every email to one internal inbox for rehearsals.
Procurement is CC'd on every PO email. A PO sends once; a resend is a separate, deliberate,
recorded action.

## Scope

**D-25 · IT and non-IT items; no repairs in the pilot.** (user)
Non-IT items, such as furniture, go through exactly the same flow. Categories carry the
differences:
- `classification` (IT / NON_IT), copied from HRMS `AssetCategory`
- `requiresSerial` (false for most furniture)
- a category-specific QC checklist (e.g. a chair: "No damage", "Matches PO spec", "All parts present")

Reports and the register can be filtered by IT / non-IT. Consumables that aren't tracked one by
one (stationery) are still out of scope.

Repairs exist in HRMS (`asset.repairs.ts`) and can be ported in ~1–2 days if Rising asks during
the pilot.

**D-26 · English UI only.** (ours) Dates show as `22 Nov 2026`, in the Asia/Dhaka time zone.

**D-27 · Responsive web, so the receiving and QC screens work on a phone, with direct camera
capture.** (ours) No native app.

## Corrections and go-live

**D-28 · Mistakes are fixed by recorded corrections, never by rewriting history.** (ours)
- **Mistyped details on records that are still open:** an edit with a required reason. Examples:
  serial, model, location, warranty, and invoice fields before QC finishes. Each edit writes a
  `Correction` row with the old and new values.
- **Closed history:** fixed by compensating actions, never by editing.
  - Wrong handover → "Correct handover" closes it with reason CORRECTION and opens the right one.
  - QC passed by mistake → a re-check; if that fails, the item is retired.
  - Wrong approval → the IT Manager cancels with a reason, and the employee writes a new
    requisition.

The DB triggers (D-18) allow updates only on open-record fields.

**D-30 · Host both client and server on Vercel (Bytespate's account).** (user)
Details are in 02-architecture §8. The consequences we accepted:
- **Pro plan.** Hobby is for non-commercial use only, and its cron runs anywhere within the hour.
- **Two projects.** Next.js `/api` rewrites keep cookies first-party.
- **Uploads go directly from the browser to Cloudinary.** This works around the 4.5 MB body limit.
- **PDFs use `puppeteer-core` + `@sparticuz/chromium`.** This keeps the function under 250 MB.
- **Vercel Cron replaces node-cron.** It runs on UTC, so jobs are scheduled at `0 3 * * *` for
  09:00 Dhaka.
- **OCR runs in the browser (Tesseract.js, D-11),** so it never touches the server's limits.
- **Pooled Postgres connections.**
- **Rate limits use a Postgres table, not Redis (D-31).**
- **Functions run in Singapore (`sin1`).**

Rejected:
- Server on a VPS with Docker, which is how HRMS runs. That means more to operate, and you prefer Vercel.
- Moving the API into Next.js route handlers. Every copied HRMS Express route would have to be
  rewritten.

**D-31 · No background or event-driven infrastructure. Only Vercel, Supabase (Postgres) and the file store.** (user)
- **No Redis or Upstash, no queues, no `waitUntil`, no workers.** Login rate limiting uses a
  Postgres table.
- **Emails are sent synchronously inside the request, after the transaction commits.** A failure
  is recorded, and the action still succeeds. Email itself stays, because the SRS requires it:
  - the PO emailed to the vendor (SRS §3 step 5)
  - emails for approvals, updates and warranty reminders (SRS §7)
- In-app notifications are database rows read by polling every 60 s. There are no live
  connections.
- **Vercel Cron stays** (user, 2026-11-22). It's a scheduled HTTP call, not a background process.
  One daily call at `0 3 * * *` UTC (09:00 Dhaka) runs:
  - the warranty and useful-life reminders
  - the stuck-requisition digest
  - the heartbeat

  Each run is idempotent through `ReminderSent`.

**D-32 · Libraries: sonner, a drawer, cmdk, NumberFlow, zustand and Swagger.** (user;
details in 02-architecture §1 "Libraries")
- **Drawer: Base UI `Drawer`** (user, 2026-11-22). vaul was considered and rejected: its README
  says the project is unmaintained, and it's built on Radix Dialog, a second primitive library
  next to Base UI.
- **zustand** holds only UI state. Server data lives in TanStack Query. Two copies of the same
  data in two caches is how screens start disagreeing.
- **Swagger** reuses HRMS's route-table generator, so the docs can't list a route that doesn't
  exist. It adds request-body schemas from the zod validators, which HRMS lacks.
  The `validate(schema)` middleware both checks the body and records the schema for the docs.
- **Animation** follows Emil Kowalski's rules (the `emil-design-eng` skill) using CSS.
- **From Emil Kowalski's curated list (the `pick-ui-library` skill)** (user, 2026-11-22):
  - **recharts**: reports and dashboard charts, in P5
  - **Virtuoso**: long tables, in P4/P5
  - **Already present:** base-ui, cmdk, Sonner, NumberFlow, zustand, clsx, cva and next-themes
  - **Not used:** Vaul (replaced by the Base UI Drawer), motion (only if springs are ever
    needed), input-otp, Leva, torph, Cobe, Satori, shiki, Liveline and dnd kit. This pilot has
    no use for them.

**D-29 · Requisitions already on paper at go-live finish on paper.** (ours)
They are not imported, and they are not counted in the pilot's "≥ 90% through the app" measure.
Rejected: importing them with backdated stage history. That's extra build work, and the waiting
days would be made up.
