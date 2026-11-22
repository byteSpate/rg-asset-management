# 02 — Architecture

Status: draft for approval · 2026-11-22 · Read [01-product-design.md](01-product-design.md) first.

## 1. Shape

Same stack and layout as HR-MNG-V1, so HRMS code can be copied without being translated (03-decisions D-01, D-02).

```
asset-management/
├── server/          Express 5 + TypeScript, Prisma 7, PostgreSQL, Vitest + Supertest
│   ├── prisma/      schema.prisma, migrations/, seed.ts
│   └── src/
│       ├── config/       env (zod), prisma singleton, cors
│       ├── middleware/   requireAuth, requirePermission, errorHandler, rate limit
│       ├── core/         audit, events, notifications, mailer, pdf, export, import, media, ids, settings, clock
│       ├── modules/      auth, users, departments, categories, vendors,
│       │                 requisitions, quotations, purchaseOrders, receiving, ocr, qc,
│       │                 assets, assignments, warranty, reports, dashboard
│       ├── jobs/         handlers called by Vercel Cron: warranty reminders, stuck digest, useful-life ending
│       ├── templates/    email + PDF HTML (letter, PO, tag label, reports)
│       └── vercel.json   crons, function maxDuration/memory, region
├── client/          Next.js 16 (App Router), React 19, TanStack Query, react-hook-form + zod,
│                    base-ui + Tailwind (HRMS `components/ds` design system); rewrites /api/* → server
├── docker-compose.yml   local development only (Postgres + both apps)
└── docs/
```

Two packages, no monorepo tooling (same as HRMS). API is REST/JSON under `/api`. The client never
talks to the DB.

### Libraries (D-32)

| Need | Library | Rule |
|---|---|---|
| Toasts | `sonner` (already in HRMS) | One `<Toaster />` in the app layout; `toast()` from anywhere. Success, error and "sent / failed → retry" feedback (e.g. the PO email) |
| Drawers / bottom sheets | Base UI `Drawer` (D-32) | Mobile sheets: receiving, QC checklist, handover, filters. Desktop keeps side panels/dialogs |
| Command menu | `cmdk` | ⌘K / Ctrl+K: jump to any requisition, PO, item tag or person, plus actions the user's permissions allow. Rendered inside the Base UI `Dialog` (not cmdk's own Radix dialog). **No open/close animation**: it's used many times a day |
| Animated numbers | `@number-flow/react` | Dashboard counts, "days waiting" and tracking board totals. Respects `prefers-reduced-motion`. **Never used for money** in tables or forms, where amounts show plainly |
| Client UI state | `zustand` | **UI state only**: sidebar, command menu open, table filters/sort, multi-step form drafts (requisition, receiving). **Server data stays in TanStack Query**, never copied into a store. Persisted bits (filters, sidebar) use `persist` with `localStorage` wrapped in try/catch |
| API docs | `swagger-ui-express` + generated OpenAPI 3.1 (HRMS `apiDocs/`) | Served at `/api/docs`, off in production unless `API_DOCS=on` (HRMS rule). Request bodies come from the same zod schemas that validate them (`z.toJSONSchema`, zod 4) |
| Charts | `recharts` | Management dashboard and reports (P5): days per stage, purchases by vendor (price-restricted), QC pass/fail by vendor, warranties ending by month. Colours come from the design system's tokens and work in light and dark mode |
| Long tables | `react-virtuoso` (`TableVirtuoso`) | Item register, item search, tracking board, audit history (P4/P5). Used for any list that can pass ~200 rows. Header stays sticky, and keyboard focus order is kept |
| Motion | CSS transitions + Base UI `data-starting-style`/`data-ending-style` | No animation library by default. Emil's rules: `ease-out` custom curves, UI motion < 300 ms, `scale(0.97)` on press, origin-aware popovers, reduced-motion respected. `motion` is added only if a gesture truly needs springs |

## 2. Module boundaries

Each module = `*.routes.ts` → `*.controller.ts` (HTTP only) → `*.service.ts` (rules + Prisma) →
pure helpers (`*.status.ts`, `*.stage.ts`, `*.access.ts`) tested without mocks. HRMS convention.

| Module | Owns | Depends on |
|---|---|---|
| `auth` | login, refresh, invite, password reset, sessions | users, mailer |
| `users` | User, ID Code, role, permission overrides, deactivate | departments, assignments (on deactivate) |
| `departments` | Department, membership | — |
| `categories` | AssetCategory (+ default useful life, requires serial, QC checklist) | — |
| `vendors` | Vendor list | — |
| `requisitions` | Requisition, letter PDF, stage machine, stage history | users, categories, workflow core |
| `quotations` | Quotation, selection, approval | requisitions, vendors |
| `purchaseOrders` | PO, PO PDF, approval, send/resend | quotations, vendors, mailer |
| `receiving` | GoodsReceipt, ReceivedUnit, invoice scan review | purchaseOrders, ocr, media |
| `ocr` | stores `OcrResult` sent by the client (Tesseract.js runs in the browser) | receiving |
| `qc` | QcInspection; on pass creates Asset | receiving, assets |
| `assets` | Asset, tags, derived status, useful life, retire, labels | categories |
| `assignments` | handover, return, acknowledge, auto-return on leave | assets, users |
| `warranty` | reminders (job), warranty views | assets, settings |
| `reports` | 8 reports, PDF/XLSX | everything (read-only) |
| `dashboard` | "Waiting for me", tracking board | requisitions, assets |

Rule: **modules write only their own tables**. Cross-module writes go through the other module's
service function, accepting an optional `tx` (HRMS `assignAsset(…, tx)` pattern) so a single step
(e.g. QC pass → create asset → reserve for requisition → advance stage) is one transaction.

## 3. Data model (Prisma, abbreviated)

All ids `uuid`. All timestamps UTC `timestamptz`; display in `Asia/Dhaka`. Money `Decimal(14,2)`, BDT only (D-12).
"Human" numbers come from `IdCounter` (HRMS pattern) with a yearly series where noted.

### People
```prisma
model User {
  id String @id @default(uuid())
  idCode String @unique            // SRS "ID Code" — admin enters Rising's staff ID (D-15)
  fullName String
  email String @unique
  phone String?
  designation String?
  passwordHash String
  role Role
  departmentId String
  department Department @relation(...)
  isActive Boolean @default(true)
  deactivatedAt DateTime?  deactivatedBy String?
  mustChangePassword Boolean @default(true)
  permissionOverrides UserPermission[]
  createdAt DateTime @default(now())  updatedAt DateTime @updatedAt
}
enum Role { EMPLOYEE DEPT_REVIEWER IT_MANAGER IT_OFFICER PROCUREMENT STORE QC FINANCE MANAGEMENT SYS_ADMIN }

model UserPermission {          // per-user grant/revoke on top of role defaults
  userId String  key String  granted Boolean   // false = explicit revoke
  updatedBy String  updatedAt DateTime @updatedAt
  @@id([userId, key])
}
model Department { id, code @unique, name @unique, isActive, users User[] }
model RefreshToken / PasswordResetToken   // copied from HRMS auth
```
Department reviewers are resolved in two tiers:
1. Users in the requester's department who have `requisition.dept_review`. This means role
   `DEPT_REVIEWER`, or the permission granted.
2. If there are none, or the requester is the only one, **HR fallback reviewers**: users with
   `requisition.dept_review_any`, in any department.

The requester is always excluded. If both tiers are empty, the requisition can't be submitted,
and the admin gets a warning in Settings.

### Catalogue
```prisma
model AssetCategory {
  id, code @unique, name @unique
  classification AssetClassification      // IT | NON_IT (HRMS), D-25
  requiresSerial Boolean @default(true)
  defaultUsefulLifeMonths Int?
  defaultWarrantyMonths Int?
  qcChecklist Json        // ["Powers on","No physical damage","Matches PO spec","Serial recorded"]
  isActive Boolean
}
model Vendor {
  id, code @unique ("V-0001"), name @unique
  contactPerson String?  email String  phone String?  address String?
  tradeLicenseNo String?  binVat String?  notes String?
  isActive Boolean @default(true)     // deactivate, never delete (it's referenced by POs)
  createdBy, updatedBy, timestamps
}
```

### Requisition and its trail
```prisma
model Requisition {
  id String @id
  refNo String @unique                  // REQ-2026-0001 (yearly series)
  requesterId String  departmentId String   // department frozen at submit
  categoryId String
  quantity Int @default(1)              // one item type per requisition (D-07)
  specification String                  // what exactly
  purpose String                        // why (justification)
  urgency Urgency @default(NORMAL)      // NORMAL | URGENT
  neededBy DateTime?
  replacesAssetId String?               // optional: "this replaces RG-AST-00017"
  stage RequisitionStage                // current stage (denormalised; history is truth)
  fulfilment Fulfilment?                // FROM_STORE | PURCHASE — set at IT decision
  letterVersion Int @default(1)         // letter template version used
  submittedAt DateTime?  closedAt DateTime?
  stages RequisitionStageEntry[]
  quotations Quotation[]  purchaseOrders PurchaseOrder[]
  reservations Asset[] @relation("ReservedFor")
}

enum RequisitionStage {
  DRAFT DEPT_REVIEW IT_DECISION
  QUOTATION QUOTE_APPROVAL PO_DRAFT PO_APPROVAL AWAITING_DELIVERY QC
  AWAITING_HANDOVER CLOSED REJECTED CANCELLED
}

model RequisitionStageEntry {           // append-only: SRS §4 "who has it, since when"
  id String @id
  requisitionId String
  stage RequisitionStage
  holderRole Role                       // queue that holds it (e.g. IT_MANAGER)
  holderUserId String?                  // a specific person when known (e.g. requester for DRAFT)
  enteredAt DateTime                    // when it arrived with this holder
  leftAt DateTime?                      // null = current
  exitAction String?                    // APPROVED | REJECTED | SENT_BACK | CANCELLED | ADVANCED
  actorId String?                       // who moved it on
  note String?                          // reason (required for REJECTED / SENT_BACK / CANCELLED)
  @@index([requisitionId, enteredAt])
  @@index([leftAt, stage])
}
```
Days waiting = `now − enteredAt` of the entry with `leftAt = null`. Total days = `now − submittedAt`.
A partial unique index (hand-written SQL, HRMS precedent) enforces **one open entry per requisition**.

### Buying
```prisma
model Quotation {
  id, requisitionId, vendorId
  unitPrice Decimal  quantity Int  totalPrice Decimal   // total = unit × qty + delivery/other
  otherCharges Decimal @default(0)
  deliveryDays Int?  warrantyMonths Int?  validUntil DateTime?  notes String?
  attachmentId String?                   // scanned quotation
  isSelected Boolean @default(false)     // one selected per requisition (partial unique)
  selectionNote String?                  // why this one ("cheapest", "faster delivery")
  createdBy, createdAt
}
model PurchaseOrder {
  id, poNo @unique                       // PO-2026-0001
  requisitionId, vendorId, quotationId   // partial unique: one non-CANCELLED PO per quotation
  status PoStatus                         // DRAFT | PENDING_APPROVAL | APPROVED | SENT | PARTIALLY_RECEIVED | RECEIVED | CANCELLED
  lines PoLine[]                          // pilot: one line (D-07); table kept for growth
  subtotal, otherCharges, total Decimal
  deliveryAddress String  terms String?
  approvedBy, approvedAt, sentAt, sentTo String, sendCount Int @default(0)
  pdfAttachmentId String?                 // frozen PDF as sent
}
model PoLine { id, poId, categoryId, description, quantity, unitPrice, lineTotal }
model PoDispatch { id, poId, to, cc, sentBy, sentAt, emailDispatchId, kind (SEND|RESEND) }   // append-only
```

### Receiving, OCR, QC
```prisma
model GoodsReceipt {
  id, grnNo @unique (GRN-2026-0001), poId
  receivedBy, receivedAt
  invoiceNo String?  invoiceDate DateTime?  invoiceTotal Decimal?
  invoiceAttachmentId String              // the photo/PDF
  ocrResultId String?                     // what the scanner read (kept for audit + accuracy stats)
  units ReceivedUnit[]
}
model OcrResult {
  id, attachmentId, provider String, model String
  status (PENDING|DONE|FAILED), raw Json, extracted Json, confidence Json?
  durationMs Int?  error String?  createdAt
}
model ReceivedUnit {
  id, receiptId, poLineId
  serialNumber String?  model String?  brand String?
  status UnitStatus                       // AWAITING_QC | PASSED | FAILED_RETURNED
  assetId String? @unique                 // set when QC passes
}
model QcInspection {                       // append-only; a re-check is a new row
  id, unitId, inspectorId, inspectedAt
  checklist Json                           // [{item, ok:boolean, note?}]
  result QcResult (PASS|FAIL)  note String?   // note required on FAIL
  photos via Attachment
}
```

### Items and custody
```prisma
model Asset {
  id, assetTag @unique                     // RG-AST-00001 (D-14)
  categoryId, name, brand?, model?, serialNumber? @unique
  source AssetSource                        // QC_PASSED | GO_LIVE_IMPORT
  receivedUnitId String? @unique            // null only for GO_LIVE_IMPORT
  vendorId String?  purchaseCost Decimal?  // price-restricted fields
  purchaseDate DateTime?
  warrantyMonths Int?  warrantyStart DateTime?  warrantyEnd DateTime?   // end stored for querying
  usefulLifeMonths Int?  usefulLifeConfirmedBy String?  usefulLifeConfirmedAt DateTime?
  location String?
  lifecycle AssetLifecycle @default(ACTIVE) // ACTIVE | RETIRED — only human decisions are stored
  retiredAt, retiredBy, retirementReason
  needsCheck Boolean @default(false)        // set by auto-return on leave; IT Officer clears it
  reservedForRequisitionId String?          // RESERVED status
  assignments AssetAssignment[]
}

model AssetAssignment {                     // copied from HRMS, append-only, one open row per asset
  id, assetId, userId
  requisitionId String?                     // what this handover fulfilled
  assignedAt, assignedBy, conditionOut, issueNote?
  acknowledgedAt DateTime?
  returnedAt?, returnedTo?, conditionIn?, returnNote?
  returnReason ReturnReason?                // RETURNED | REASSIGNED | LEFT_COMPANY | CORRECTION
}
enum AssetCondition { NEW GOOD FAIR DAMAGED UNKNOWN }  // UNKNOWN only for auto-return on leave
```
Derived status (pure function, from HRMS `asset.status.ts`, extended):
`RETIRED` > `IN_USE` (open assignment) > `RESERVED` (reservedFor set) > `IN_STORE`.
`RETURNED_TO_VENDOR` is a ReceivedUnit state, so it never becomes an Asset.

### Shared
```prisma
model Attachment { id, ownerType, ownerId, kind, publicId @unique, fileName, bytes, format, uploadedBy, uploadedAt }
  // One generic table (replaces HRMS's asset-or-assignment AssetAttachment).
  // ownerType ∈ ASSET | ASSIGNMENT | QUOTATION | PO | RECEIPT | QC_INSPECTION.
  // The signed-URL check (D-21) resolves the owner and applies that owner's view rule:
  // e.g. QUOTATION/PO/RECEIPT need price.view.
model Correction { id, entityType, entityId, field, oldValue Json, newValue Json, reason, actorId, at }  // append-only (D-28)
model AuditLog   { id, entityType, entityId, action, actorId, before Json?, after Json?, at }   // HRMS
model Event / Notification / EmailDispatch                                                      // HRMS
model IdCounter  { id String @id, value Int }   // keys: REQ-2026, PO-2026, GRN-2026, AST, VEN
model Setting    { key String @id, value Json, updatedBy, updatedAt }
```

### Corrections (D-28)
- **Field fixes on records that are still open.** Examples: Asset serial/model/location/warranty, and
  GoodsReceipt invoice fields before QC finishes. They go through `correct(entity, field, value, reason)`,
  which writes a `Correction` row and an AuditLog row, then updates the field. Reason is required.
- **Closed history rows are never updated.** Fixes are compensating actions:
  - `correctHandover` closes the wrong assignment with `returnReason = CORRECTION` and opens the
    right one.
  - `requestQcRecheck` adds a new QcInspection. If it fails, the item is retired with that reason.
- The triggers allow updates only on the open-record fields listed above. A closed
  `AssetAssignment` or `RequisitionStageEntry` can't change.

### Never-delete guarantees
No `DELETE` routes on Requisition, RequisitionStageEntry, Quotation, PurchaseOrder, PoDispatch,
GoodsReceipt, ReceivedUnit, QcInspection, Asset, AssetAssignment, AuditLog. A migration adds a
Postgres trigger that raises on `DELETE` from those tables, and on `UPDATE` of closed history rows
(`RequisitionStageEntry` with `leftAt` set, `AssetAssignment` with `returnedAt` set). Belt and braces, so
even a bad script can't break SRS rule 10.

## 4. Workflow engine (requisition stages)

One pure module `requisition.machine.ts` holds the transition table. Services call
`advance(reqId, action, actor, payload, tx)`, which:

1. loads the requisition and its open stage entry `FOR UPDATE`
2. checks `(currentStage, action)` is in the table and that the actor may perform it (§5)
3. runs the action's guard (e.g. reject needs a note; `FROM_STORE` needs an IN_STORE unit of that category)
4. closes the open entry (`leftAt`, `exitAction`, `actorId`, `note`)
5. opens the next entry with the next holder role
6. writes `AuditLog`, emits an `Event` (→ notifications + email)

| From | Action | Actor permission | To | Holder |
|---|---|---|---|---|
| DRAFT | submit | owner | DEPT_REVIEW | DEPT_REVIEWER (dept) |
| DEPT_REVIEW | approve | `requisition.dept_review` (same dept, not self) | IT_DECISION | IT_MANAGER |
| DEPT_REVIEW / IT_DECISION | reject (note) | the same as approve | REJECTED | — |
| IT_DECISION | approve_from_store (assetIds) | `requisition.it_decide` | AWAITING_HANDOVER | IT_OFFICER |
| IT_DECISION | approve_purchase | `requisition.it_decide` | QUOTATION | PROCUREMENT |
| QUOTATION | submit_selection | `quotation.manage` (≥1 quote, one selected) | QUOTE_APPROVAL | IT_MANAGER |
| QUOTE_APPROVAL | approve | `quotation.approve` | PO_DRAFT (PO created, pre-filled from quote) | PROCUREMENT |
| QUOTE_APPROVAL | send_back (note) | `quotation.approve` | QUOTATION | PROCUREMENT |
| PO_DRAFT | submit_po | `po.manage` | PO_APPROVAL | IT_MANAGER |
| PO_DRAFT | reopen_quotes (note) | `po.manage` | QUOTATION (PO → CANCELLED) | PROCUREMENT |
| PO_APPROVAL | approve_and_send | `po.approve` | AWAITING_DELIVERY | STORE |
| PO_APPROVAL | send_back (note) | `po.approve` | PO_DRAFT (same PO, editable again) | PROCUREMENT |
| AWAITING_DELIVERY | receive (≥1 unit) | `receiving.manage` | QC | QC |
| QC | inspect (per unit) | `qc.inspect` | see the rule below | — |
| AWAITING_HANDOVER | handover (all reserved units) | `assignment.manage` | CLOSED | — |
| DRAFT / DEPT_REVIEW / IT_DECISION | cancel | owner (before the IT decision) | CANCELLED | — |
| any open after IT decision | cancel (note) | `requisition.it_decide` | CANCELLED (releases reservations, cancels unsent PO) | — |

**Receiving and QC with partial deliveries.** Units carry their own state. The requisition stage
is recomputed after every receive or inspect, in this order:
1. Passed units = quantity → AWAITING_HANDOVER (IT_OFFICER).
2. Any unit AWAITING_QC → QC (QC).
3. Otherwise, more units still to come (ordered − received + failed) → AWAITING_DELIVERY (STORE).

A new stage entry opens only when the computed stage changes, so the days-waiting count stays
honest. Partial handover is not supported in the pilot: the IT Officer hands over once every unit
has passed.

**PO email.** It goes out in the same request that approves the PO, but **after the
transaction commits**. If sending fails, the PO stays APPROVED-not-SENT and shows "Send failed —
retry" to Procurement. No double sends, because `sendCount` is checked and `PoDispatch` is the record.

Employee visibility (SRS §4) is a pure function of `stage`. For the requester, any stage after
IT_DECISION maps to `"PROCESSING"`. The serializer returns only `{refNo, item, quantity, submittedAt,
publicStatus, rejectionReason?, handedOverAssets?}`.

## 5. Permissions

Permission keys (strings), with role defaults in code (`permissions.defaults.ts`) and per-user
overrides in `UserPermission`. `effective = roleDefaults[role] ∪ granted − revoked`. Some keys are
**never grantable** to EMPLOYEE (`price.view`, `vendor.view`). This is a hard rule, from SRS §6.5.

Keys: `requisition.create`, `requisition.view_own`, `requisition.dept_review`, `requisition.dept_review_any`, `requisition.it_decide`,
`requisition.view_all`, `quotation.manage`, `quotation.approve`, `po.manage`, `po.approve`,
`receiving.manage`, `qc.inspect`, `asset.view_all`, `asset.manage`, `asset.retire`,
`asset.useful_life`, `assignment.manage`, `vendor.view`, `vendor.manage`, `category.manage`,
`price.view`, `report.view`, `report.purchase`, `user.manage`, `settings.manage`, `import.run`.

Middleware: `requirePermission(key)` (shape of HRMS `requireSalesPermission`, with a 30 s cached
lookup per function instance, so a permission change takes effect within 30 s). Every serializer that can output prices takes the caller's permission set and **omits** price
and vendor fields when `price.view` / `vendor.view` are absent (HRMS `asset.access.ts`).
The client receives `me.permissions` and uses them only to hide navigation. The server is the authority.

## 6. Integrations

| Concern | Choice | Notes |
|---|---|---|
| Files (invoices, photos, PDFs) | Cloudinary via HRMS `media` module, signed URLs | **Uploads go straight from the browser to Cloudinary**, using a signature the server issues (`POST /api/uploads/sign`). The server then records the `publicId`. This avoids Vercel's 4.5 MB request-body limit, since phone photos are often bigger. HRMS's multer upload path is dropped. Signed URL access is checked against the owner entity (fixes HRMS EC-14) |
| Email | Nodemailer over SMTP (HRMS `utils/mailer.ts`, writes `EmailDispatch`) | `MAIL_MODE=live|redirect|log`. `redirect` sends every email to one inbox (rehearsal). Pilot runs `live`. |
| PDF | `puppeteer-core` + `@sparticuz/chromium` (HRMS `utils/pdf.ts` adapted: no long-lived shared browser, one browser per function instance, reused while it's warm) | Letter, PO, tag labels, reports. Runs on the PDF routes with 1–2 GB memory and `maxDuration` 60 s. Full `puppeteer` with its bundled Chromium is too big for a Vercel function (250 MB). Generated PDFs that must stay the same (sent PO, issued letter) are stored in Cloudinary and served from there, not regenerated |
| Excel | exceljs (HRMS `utils/export`) | Reports + import templates |
| OCR | **Tesseract.js in the browser** (D-11), with `eng` + `ben` trained data served from `client/public/tessdata/` | Flow on the receiving screen:<br>1. Photo → Tesseract.js recognises the text in a web worker, on the device.<br>2. `parseInvoiceText(text, po)` (a pure function shared in `client/lib/ocr/`) fills invoice no., date, total and serials.<br>3. The officer checks and corrects them.<br>4. Save sends the fields plus `{ rawText, parsed }`, and the server stores the `OcrResult`.<br>5. The photo itself goes straight to Cloudinary.<br>No server-side OCR and no extra service. Manual entry always works |
| QR/labels | `qrcode` package; QR encodes the item page URL | Label PDF sized for A4 sticker sheets |
| Jobs | **Vercel Cron Jobs** call `GET /api/jobs/<name>`. Each call is protected by the `CRON_SECRET` bearer header. node-cron is dropped, because a serverless function doesn't stay running | Vercel cron uses UTC: `0 3 * * *` = 09:00 Dhaka. It runs warranty + useful-life reminders and the stuck digest. Each job is idempotent through a `ReminderSent(assetId, kind, threshold)` unique row, so a retry or double fire sends nothing twice. Needs Vercel **Pro**: on Hobby, cron jobs only promise "within the hour" |
| Email sending | **Synchronous, inside the request, after the transaction commits.** There is no background work, `waitUntil` or queue (D-31). The shared SMTP transporter is reused while the instance is warm, and sends to several recipients run in parallel (`Promise.allSettled`). A failed send is recorded in `EmailDispatch` and never undoes or blocks the action. The **PO email** reports its result to the user (sent / failed → retry) | Adds roughly 0.5–2 s to actions that email someone. That's acceptable at pilot scale |
| Rate limiting | Login attempts are counted in Postgres: `RateLimitBucket { key @id, windowStart, count }`, updated with one atomic `INSERT … ON CONFLICT DO UPDATE` (D-31) | No Redis or other extra service. One shared counter works across every Vercel instance |

## 7. Security

- JWT access tokens (short) + rotating refresh tokens in httpOnly cookies (HRMS `auth`).
  Rate-limited login. Admin invites users. First login forces a password change.
- Helmet, CORS allow-list, zod validation on every body/query, central `errorHandler` (HRMS).
- Deactivated users can't log in. Their refresh tokens are revoked on deactivation.
- Price/vendor omission is tested per role (one test per serializer, per role), the same as HRMS `asset.access.test.ts`.
- Backups: daily Postgres dump + point-in-time recovery from the managed provider. Restores are rehearsed once before go-live.

## 8. Deployment (pilot): Vercel (D-30)

**Two Vercel projects from the one repo, on Bytespate's Vercel team (Pro plan):**

| Project | Root | Runs as | Domain |
|---|---|---|---|
| `rg-assets-web` | `client/` | Next.js 16 | `assets.<domain>` |
| `rg-assets-api` | `server/` | Express 5 on Vercel Functions (zero-config Express, Fluid compute). `src/index.ts` exports the `app` and doesn't call `app.listen` on Vercel | `api.assets.<domain>` (internal) |

- **One origin for the browser.** The client's `next.config.ts` rewrites `/api/:path*` to the API
  project. The browser only ever talks to `assets.<domain>`, so the httpOnly refresh cookie is
  first-party and CORS stays trivial. HRMS's cross-origin cookie setup isn't needed.
- **Region:** functions in `sin1` (Singapore), next to the database and closest to Dhaka.
- **Database:** managed Postgres in Singapore. The default is Supabase, the same as HRMS, used for the
  database only. Runtime uses the **pooled** connection string (transaction pooler), because each
  function instance opens its own connections and would otherwise exhaust Postgres. Migrations use
  the direct URL from CI or a developer machine, never from a function. Prisma 7 with
  `@prisma/adapter-pg`, as in HRMS.
- **Backups:** the provider's daily backups, plus point-in-time recovery. PITR is a paid add-on;
  turn it on for the pilot. Restores are rehearsed once (05 §2).
- **Environments:**
  - **Production** = the pilot.
  - **Preview** deployments = staging. They use a separate staging database, with
    `MAIL_MODE=redirect` and Vercel Cron off. Vercel only runs cron jobs in production.
  - Environment variables are set per environment in Vercel, not in `.env` files.
- **Function settings (`vercel.json`):** zero-config Express deploys the whole app as **one**
  function, so its settings apply to every route: `maxDuration` 60 s and 2 GB memory, which PDF and
  OCR need. Most requests use far less than either limit. Settings can't be set per route, so if
  cost or cold starts become a problem, the fix is to split PDF and OCR into a second function
  entry.
- **Release:** merging to `main` deploys production. Migrations run first, through a CI step
  (`prisma migrate deploy` against the direct URL), and only forward-compatible migrations are
  allowed during the pilot.
- **Local dev:** `docker-compose.yml` (Postgres + both apps), or `vercel dev`.

## 9. Testing

- Pure units (machine table, status, stage visibility, permissions, warranty maths): Vitest, no mocks.
- Service + route tests with Supertest against a test DB (HRMS pattern).
- One end-to-end happy path per flow branch (from store / purchase / QC fail and replacement / leaver),
  driven through the API, plus a Playwright smoke test of the main screens.
- `npm test` = `tsc --noEmit && vitest run` (HRMS).
