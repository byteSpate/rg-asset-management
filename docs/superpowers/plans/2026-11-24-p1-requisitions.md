# P1 Requisitions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an employee writes a requisition, which becomes a letter (REQ-2026-0001) with a PDF. Their
department checks it, then the IT Manager decides: from store, buy, or reject. Every hand-off is
recorded with who held it and for how long. The employee sees only "being processed" after the
IT decision, and Management sees every open requisition on a tracking board.

**Architecture:** a new `requisitions` module (routes → service → pure `requisition.machine.ts` and
`requisition.access.ts`) on top of the P0 core (audit, ids, notify, pdf, permissions, waiting
providers). A `categories` module supplies the item types. A minimal `Asset` table exists only so
the IT Manager can reserve in-store units. Assets are created from P3 on. One hand-written
migration adds the tables, the "one open stage entry" index and the never-delete triggers. The
client adds My requisitions, the form, the detail and letter view, the review queues (on "Waiting
for me"), the tracking board and Categories admin, in the Sunrise look (DESIGN.md).

**Tech Stack:** Express 5, Prisma 7 (adapter-pg), Postgres 16, zod 4, Vitest + Supertest / Next.js 16,
React 19, TanStack Query 5, base-ui, Tailwind, `tsx --test`.

**Spec:**
- `docs/01-product-design.md` §3–5, §7, §9, §10
- `docs/02-architecture.md` §2–5
- `docs/03-decisions.md` D-04 to D-09, D-18, D-23, D-26, D-28
- `docs/05-pilot-plan.md` (the P1 row)
- `DESIGN.md`

## Global Constraints

- **Stages:** `DRAFT DEPT_REVIEW IT_DECISION QUOTATION QUOTE_APPROVAL PO_DRAFT PO_APPROVAL AWAITING_DELIVERY QC AWAITING_HANDOVER CLOSED REJECTED CANCELLED`.
- **Reference:** `REQ-<Dhaka year>-0001`, via `nextNumber(tx, "REQ")`. Assigned at **submit**, not at draft.
- **One item type per requisition.** Quantity is a whole number from 1 to 50 (D-07).
- **Form fields (D-08):** category, quantity, specification, purpose, urgency (NORMAL or URGENT),
  neededBy (optional, today or later in Dhaka), replacesAssetTag (optional free text in P1).
  Requester, ID Code, department and designation are filled from the user.
- **Department check (D-05):** any one active holder of `requisition.dept_review` in the
  requisition's department, never the requester. A holder of `requisition.dept_review_any` can
  review any department. Submitting is refused (409) when no reviewer exists besides the requester.
- **Rejection and cancel notes:** a reason is required for reject, and for cancel after the IT
  decision. The trimmed note must be at least 3 characters.
- **The requester can cancel** in DRAFT, DEPT_REVIEW or IT_DECISION. After that, only
  `requisition.it_decide` can cancel, with a note. Cancelling releases reserved assets.
- **From store (D-09):** the IT Manager picks exactly `quantity` assets of the same category that
  are ACTIVE and not reserved. All or nothing.
- **Employee view (SRS §4):** for the requester, any stage after IT_DECISION maps to
  `publicStatus = "PROCESSING"`. The requester response holds only `{id, refNo, category name,
  quantity, specification, purpose, urgency, neededBy, submittedAt, publicStatus, rejectionReason?}`,
  with no history and no holders.
- **Stuck threshold:** Setting `tracking.stuckDays` (default 3), counted in calendar days.
- **History:** append-only. No DELETE routes. DB triggers refuse DELETE on Requisition,
  RequisitionStageEntry and Asset, and refuse UPDATE of a stage entry whose `leftAt` is set (D-18).
- **Writes:** every stage change writes the stage entry, an AuditLog row and notifications in one
  transaction. Emails go out after commit (D-31).
- **UI:**
  - DESIGN.md: Action Green for actions; yellow only for "waiting for you"; reference numbers in
    `font-mono`; Archivo headings; confirm in AlertDialog.
  - Dates as `22 Nov 2026`, Asia/Dhaka (D-26).
  - 44 px touch targets on phones.
- **Commands:**
  - **Server:** unit tests `npm test` (`tsc --noEmit && vitest run`); integration tests
    `npm run test:int` (run it on its own; it resets `assets_test`).
  - **Client:** `npm test`, `npx tsc --noEmit`, `npx eslint app components lib`.

## Review Focus

1. **The requester is their department's only reviewer.** Submit routes to `dept_review_any`
   holders. If there are none, submit fails with 409 "No one can check requisitions from <dept>
   yet". Test in Task 4.
2. **Two IT Managers click approve at the same moment, or one double-clicks.** Exactly one
   transition happens. The second gets 409 "This requisition has already moved on", and only one
   open stage entry exists. Test in Task 4.
3. **From store with units already reserved, of the wrong category, or the wrong count.** Returns
   409 or 400 and reserves nothing (no partial reservation). Test in Task 4.
4. **The employee views their own requisition after the IT decision.** The response has no
   `stages`, no holder names and no IT notes, only `publicStatus: "PROCESSING"` (or a rejection
   reason). Test in Task 4.
5. **A needed-by date in the past, quantity 0 or 51, or a blank specification.** Returns 400 with
   the field named. Test in Task 5.

---

### Task 1: Schema and migration

**Files:**
- Modify: `server/prisma/schema.prisma`
- Create: `server/prisma/migrations/0002_requisitions/migration.sql` (hand-written; the safety
  hook blocks `prisma migrate diff`)
- Modify: `server/src/core/audit.ts` (AuditEntity gains `"REQUISITION" | "CATEGORY" | "ASSET"`;
  AuditAction gains `"SUBMIT" | "APPROVE" | "REJECT" | "CANCEL" | "RESERVE" | "RELEASE"`)
- Test: `server/src/modules/requisitions/requisition.schema.int.test.ts`

**Interfaces — Produces:**
- **Enums:** `AssetClassification {IT NON_IT}`, `Urgency {NORMAL URGENT}`,
  `Fulfilment {FROM_STORE PURCHASE}`, `RequisitionStage` (the list in Global Constraints),
  `StageExit {SUBMITTED APPROVED REJECTED SENT_BACK CANCELLED ADVANCED}`,
  `AssetSource {QC_PASSED GO_LIVE_IMPORT}`, `AssetLifecycle {ACTIVE RETIRED}`.
- **`AssetCategory`:** `id cuid, code unique, name unique, classification, requiresSerial
  Boolean @default(true), defaultUsefulLifeMonths Int?, defaultWarrantyMonths Int?,
  qcChecklist Json, isActive Boolean @default(true), timestamps`.
- **`Requisition`:** `id, refNo String? @unique` (null while DRAFT), `requesterId, departmentId,
  categoryId, quantity Int, specification, purpose, urgency, neededBy DateTime?,
  replacesAssetTag String?, stage, fulfilment Fulfilment?, letterVersion Int @default(1),
  rejectionReason String?, submittedAt?, closedAt?, timestamps`.
- **`RequisitionStageEntry`:** fields exactly as in 02-architecture §3. `holderRole` is a `Role`
  and `exitAction` a `StageExit?`. Indexes `[requisitionId, enteredAt]` and `[leftAt, stage]`.
- **`Asset` (minimal):** `id, assetTag unique, categoryId, name, brand?, model?, serialNumber?
  unique, source, lifecycle @default(ACTIVE), reservedForRequisitionId String?, location?,
  timestamps`. P3/P4 add columns.
- **Migration SQL:**
  - creates the above
  - `CREATE UNIQUE INDEX "RequisitionStageEntry_one_open" ON "RequisitionStageEntry"("requisitionId") WHERE "leftAt" IS NULL;`
  - `BEFORE DELETE` triggers on Requisition, RequisitionStageEntry and Asset calling the existing
    `forbid_history_change()`
  - a `BEFORE UPDATE` trigger on RequisitionStageEntry that raises when `OLD."leftAt" IS NOT NULL`

- [ ] **Step 1:** Write failing tests in `requisition.schema.int.test.ts`:
  - `it("refuses a second open stage entry for one requisition")`: create two entries with
    `leftAt: null`; the second rejects with Prisma code `P2002`.
  - `it("refuses to delete a requisition")`: the delete rejects with a message matching
    `/history/i`.
  - `it("refuses to update a closed stage entry")`: set `leftAt`, then update the `note`; it rejects.
  - `it("allows closing the open entry")`: updating `leftAt` from null succeeds.
- [ ] **Step 2:** Run `npm run test:int -- requisition.schema`. Expected: FAIL (the models don't
  exist).
- [ ] **Step 3:** Add the models and the migration SQL. Run `npx prisma generate`. Check that
  `server/src/test/global-setup.int.ts` applies the new migration (it runs migrate deploy on
  `assets_test`). Add the new tables to `resetDb` in `src/test/db.ts`, in delete order, using
  `TRUNCATE … CASCADE` the way it already does for AuditLog.
- [ ] **Step 4:** Run `npm run test:int -- requisition.schema`, then `npm test`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(server): requisition, stage entry, category and asset schema with never-delete triggers"`

### Task 2: Categories module

**Files:**
- Create: `server/src/modules/categories/{categories.service.ts,categories.routes.ts,categories.validators.ts,categories.int.test.ts}`
- Modify: `server/src/app.ts` (mount `/api/categories`); `server/prisma/seed.ts` (default categories)

**Interfaces — Produces:**
- `listCategories(opts: { all: boolean }): Promise<CategoryView[]>`
- `createCategory(input, actorId)`
- `updateCategory(id, patch, actorId)`
- `CategoryView = { id, code, name, classification, requiresSerial, defaultUsefulLifeMonths, defaultWarrantyMonths, qcChecklist: string[], isActive }`
- **Routes:**
  - `GET /api/categories` (signed in; `?all=1` needs `category.manage`)
  - `POST /api/categories` (`category.manage`)
  - `PATCH /api/categories/:id` (`category.manage`)
- **Seed defaults** (upsert by code):

  | Code | Name | Class | Serial | Life (months) | Warranty (months) |
  |---|---|---|---|---|---|
  | LAPTOP | Laptop | IT | yes | 48 | 12 |
  | DESKTOP | Desktop computer | IT | yes | 60 | 12 |
  | MONITOR | Monitor | IT | yes | 60 | 12 |
  | PRINTER | Printer | IT | yes | 60 | 12 |
  | CHAIR | Office chair | NON_IT | no | 60 | — |
  | DESK | Desk | NON_IT | no | 84 | — |

  IT checklist: `["Powers on","No physical damage","Matches PO spec","Serial recorded"]`.
  Non-IT checklist: `["No damage","Matches PO spec","All parts present"]`.

- [ ] **Step 1:** Write failing int tests:
  - creates with an upper-cased code, and a duplicate name is 409 with `field: "name"`
  - a deactivated category is hidden unless `all`
  - `qcChecklist` must have 1–10 non-empty strings
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement, following the `departments` module pattern. Write an audit row with
  entity `CATEGORY`.
- [ ] **Step 4:** Run `npm run test:int -- categories` and `npm test`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(server): categories module with default IT and non-IT categories"`

### Task 3: Requisition machine and access rules (pure)

**Files:**
- Create: `server/src/modules/requisitions/requisition.machine.ts`, `requisition.machine.test.ts`
- Create: `server/src/modules/requisitions/requisition.access.ts`, `requisition.access.test.ts`

**Interfaces — Produces:**
- `type ReqAction = "submit" | "dept_approve" | "dept_reject" | "it_from_store" | "it_purchase" | "it_reject" | "cancel"`
- `transition(stage: RequisitionStage, action: ReqAction): { to: RequisitionStage; holderRole: Role | null; exit: StageExit } | null`:
  - **DRAFT:** `submit` → DEPT_REVIEW (DEPT_REVIEWER, SUBMITTED)
  - **DEPT_REVIEW:** `dept_approve` → IT_DECISION (IT_MANAGER, APPROVED); `dept_reject` → REJECTED (null, REJECTED)
  - **IT_DECISION:** `it_from_store` → AWAITING_HANDOVER (IT_OFFICER, APPROVED);
    `it_purchase` → QUOTATION (PROCUREMENT, APPROVED); `it_reject` → REJECTED
  - **`cancel`:** from any open stage (not CLOSED, REJECTED or CANCELLED) → CANCELLED (null, CANCELLED)
  - everything else → null
- `isOpen(stage): boolean`: false for CLOSED, REJECTED and CANCELLED.
- `ownerMayCancel(stage): boolean`: true for DRAFT, DEPT_REVIEW and IT_DECISION.
- `publicStatus(stage): "DRAFT" | "WITH_DEPARTMENT" | "WITH_IT_MANAGER" | "PROCESSING" | "REJECTED" | "CANCELLED" | "COMPLETED"`.
- `type ViewLevel = "full" | "requester" | "none"`
- `viewLevel(req: { requesterId: string; departmentId: string; stage: RequisitionStage }, viewer: { id: string; departmentId: string; permissions: ReadonlySet<PermissionKey> }): ViewLevel`:
  - **full:** `requisition.view_all`; or `requisition.it_decide` when the stage isn't DRAFT; or
    `requisition.dept_review` in the same department when the stage isn't DRAFT; or
    `requisition.dept_review_any` when the stage isn't DRAFT
  - **requester:** the requester. Their own DRAFT, DEPT_REVIEW and IT_DECISION count as **full**.
  - **none:** everyone else

- [ ] **Step 1:** Write failing tests:
  - a table test for every allowed pair, plus `transition("QUOTATION","dept_approve") === null`
  - `publicStatus("PO_APPROVAL") === "PROCESSING"`
  - the requester at `QUOTATION` gets `"requester"`, and at `DEPT_REVIEW` gets `"full"`
  - a dept reviewer from another department gets `"none"`
  - a dept reviewer at `DRAFT` gets `"none"`
- [ ] **Step 2:** Run `npx vitest run src/modules/requisitions`. Expected: FAIL.
- [ ] **Step 3:** Implement both files as lookup tables.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(server): requisition stage machine and view rules"`

### Task 4: Requisition service

**Files:**
- Create: `server/src/modules/requisitions/requisition.service.ts`, `requisition.serialize.ts`,
  `requisition.int.test.ts`

**Interfaces:**
- **Consumes:** Task 3; `nextNumber`, `writeAudit`, `emitNotification`/`sendNotificationEmails`,
  `holdersOf`, `getAccess`, `getSetting("tracking.stuckDays")`.
- **Produces:**
  - `createDraft(requesterId, input: DraftInput): Promise<RequisitionView>`
  - `updateDraft(id, actorId, patch)`
  - `submit(id, actorId)`
  - `deptDecide(id, actorId, { approve: boolean; note?: string })`
  - `itDecide(id, actorId, { decision: "FROM_STORE" | "PURCHASE" | "REJECT"; assetIds?: string[]; note?: string })`
  - `cancel(id, actorId, note?)`
  - `getRequisition(id, viewerId): Promise<RequisitionView | RequesterView>` (404 when `viewLevel` is none)
  - `listRequisitions(viewerId, filter: { scope: "mine" | "dept_review" | "it_decision" | "all"; stage?; q? })`
  - `trackingBoard(now?): Promise<TrackingRow[]>`
  - `availableAssets(categoryId): Promise<{ id; assetTag; name; serialNumber }[]>`
- `DraftInput = { categoryId; quantity; specification; purpose; urgency; neededBy?: string /*YYYY-MM-DD*/; replacesAssetTag? }`
- `RequisitionView`: the requisition fields + `requester {id, fullName, idCode, designation}`,
  `department {id, name}`, `category {id, name, classification}`,
  `stages: {stage, holderRole, holderUserId, enteredAt, leftAt, exitAction, actorName, note}[]`,
  `currentHolderSince`, `publicStatus`, `can: { edit, submit, deptDecide, itDecide, cancel }`.
- `RequesterView`: exactly the fields named in Global Constraints, plus `can.cancel`.
- `TrackingRow = { id, refNo, item: string /* "Laptop ×1" */, department, stage, holder: string /* role label, or person's name for DRAFT */, daysWithHolder, totalDays, stuck: boolean }`
- One internal helper does every move:
  `moveStage(tx, req, action, actorId, note?) → { to, entry }`. It locks the row with
  `SELECT … FOR UPDATE` (`tx.$queryRaw`), re-reads the stage, and throws `AppError(409, "This
  requisition has already moved on")` when `transition` is null for the current stage. It closes the
  open entry, opens the next one (when the target is open), and writes the audit row.

**Rules to implement:**
- `submit`:
  - assigns `refNo`, `submittedAt` and the current `departmentId`
  - reviewers = `holdersOf("requisition.dept_review", {departmentId, excludeUserId: requester})`;
    if empty, `holdersOf("requisition.dept_review_any", {excludeUserId})`; if still empty, 409
  - notifies the reviewers with "REQ-… needs your department check"
- `deptDecide`:
  - the actor must have `dept_review` in the same department, or `dept_review_any`, and must not
    be the requester (else 403)
  - approve notifies the `it_decide` holders; reject sets `rejectionReason` and notifies the
    requester
- `itDecide`:
  - needs `requisition.it_decide`
  - **FROM_STORE:** `assetIds.length === quantity`, and every asset has the requisition's category,
    is ACTIVE and has `reservedForRequisitionId` null. It sets `reservedForRequisitionId` in one
    `updateMany` with those conditions; if the count isn't `quantity`, it throws 409 and the
    transaction rolls back. Sets `fulfilment`. Notifies the `assignment.manage` holders, and tells
    the requester "Approved — your requisition is being processed".
  - **PURCHASE:** sets `fulfilment`, notifies the `quotation.manage` holders and the requester.
  - **REJECT:** needs a note; sets `rejectionReason` and notifies the requester.
- `cancel`:
  - the requester may cancel when `ownerMayCancel`
  - otherwise it needs `requisition.it_decide` and a note
  - releases reservations (`reservedForRequisitionId` set to null) and sets `closedAt`
- All the notification emails are sent after commit.

- [ ] **Step 1:** Write failing int tests, with helpers to create users with roles and departments.
  Cover:
  - draft → submit gives `REQ-<year>-0001` and a DEPT_REVIEW open entry
  - Review Focus 1: the only reviewer is the requester → routes to `dept_review_any`; neither
    exists → 409
  - a self-approval is 403
  - a reject without a note is 400, and the reason is visible to the requester
  - Review Focus 2: `Promise.all` of two `deptDecide` approvals → one fulfils, the other rejects
    with 409, and the open-entry count is 1
  - from store reserves exactly the given assets
  - Review Focus 3: a reserved asset, the wrong category or the wrong count each give 409 or 400,
    with zero assets reserved afterwards
  - purchase → QUOTATION held by PROCUREMENT
  - Review Focus 4: the requester at QUOTATION gets `publicStatus: "PROCESSING"`, and the
    response has no `stages` key
  - the requester can cancel at IT_DECISION; at QUOTATION, the requester's cancel is 403 and the
    IT Manager's cancel with a note works and releases reservations
  - `trackingBoard` marks `stuck` when the open entry is older than `tracking.stuckDays`
  - notifications rows exist for each step
- [ ] **Step 2:** Run `npm run test:int -- requisition.int`. Expected: FAIL.
- [ ] **Step 3:** Implement the service and serializers.
- [ ] **Step 4:** Run `npm run test:int` (the full suite) and `npm test`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(server): requisition service - submit, department check, IT decision, cancel, tracking"`

### Task 5: Routes, letter PDF, waiting queues, API docs

**Files:**
- Create: `server/src/modules/requisitions/requisition.routes.ts`, `requisition.validators.ts`,
  `requisition.letter.ts`, `requisition.letter.test.ts`, `requisition.routes.test.ts`
- Create: `server/src/modules/requisitions/requisition.waiting.ts`
- Modify: `server/src/app.ts` (mount `/api/requisitions`; declare `/tracking` and `/available-assets`
  before `/:id`)

**Interfaces — Produces:**
- **Routes** (all `requireAuth`):

  | Method | Path | Permission |
  |---|---|---|
  | POST | `/api/requisitions` | `requisition.create` |
  | PATCH | `/api/requisitions/:id` | — |
  | POST | `/api/requisitions/:id/submit` | — |
  | POST | `/api/requisitions/:id/dept-decision` | — |
  | POST | `/api/requisitions/:id/it-decision` | — |
  | POST | `/api/requisitions/:id/cancel` | — |
  | GET | `/api/requisitions?scope=&stage=&q=` | — |
  | GET | `/api/requisitions/:id` | — |
  | GET | `/api/requisitions/:id/letter.pdf` | — |
  | GET | `/api/requisitions/tracking` | `requisition.view_all` |
  | GET | `/api/requisitions/available-assets?categoryId=` | `requisition.it_decide` |

- `renderRequisitionLetter(v: RequisitionView): string` returns an HTML body for `renderLetterhead`.
  It contains:
  - the reference and date
  - "To: IT Manager"
  - "Subject: Requisition for <category> ×<qty>"
  - a body built from the fields
  - the requester's name block (name, designation, ID Code, department)
  - an approval-trail table (department check and IT decision, with names and dates)
  - every value passed through `escapeHtml`
- **Validators:**
  - `quantity` z.int 1..50
  - `specification` and `purpose` trimmed, 3..2000
  - `neededBy` YYYY-MM-DD not before today's Dhaka date
  - `note` trimmed min 3 when required
- **Waiting providers** (registered at mount):
  - DEPT_REVIEW items the viewer may decide (stage label "Department check")
  - IT_DECISION for `it_decide` holders (stage label "IT decision")
  - `href: /requisitions/<id>` and `since` = the open entry's `enteredAt`
- The letter PDF:
  - **Who can download it:** anyone with view level full or requester.
  - **How it renders:** `renderPdf(renderLetterhead(...))`, with content type `application/pdf`
    and filename `<refNo>.pdf`.
  - **Before submit:** 409, because a DRAFT has no letter yet.

- [ ] **Step 1:** Write failing tests:
  - `requisition.letter.test.ts`: the output contains the refNo, "Requisition for Laptop ×2", the
    requester name and ID Code; `<script>` in the specification comes out escaped
  - `requisition.routes.test.ts` (Supertest, service mocked the way `users.routes.test.ts` does it):
    - Review Focus 5: quantity 0 or 51, blank specification, or a past neededBy → 400 with the
      field name in the message
    - tracking without `view_all` → 403
    - the PDF route sets `content-type: application/pdf` (with `renderPdf` mocked)
- [ ] **Step 2:** Run `npx vitest run src/modules/requisitions`. Expected: FAIL.
- [ ] **Step 3:** Implement. Register the waiting providers. Tag the routes for `/api/docs`.
- [ ] **Step 4:** Run `npm test` and `npm run test:int`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(server): requisition routes, letter PDF, waiting queues"`

### Task 6: Client — data layer, nav and Categories admin

**Files:**
- Modify: `client/lib/api/types.ts`, `client/lib/api/app.ts`, `client/lib/nav.ts`, `client/lib/nav.test.ts`
- Create: `client/lib/requisitions.ts`, `client/lib/requisitions.test.ts`
- Create: `client/app/(app)/admin/categories/page.tsx`

**Interfaces — Produces:**
- **API functions:** `api.categories`, `createCategory`, `updateCategory`, `requisitions(filter)`,
  `requisition(id)`, `createRequisition`, `updateRequisition`, `submitRequisition`, `deptDecision`,
  `itDecision`, `cancelRequisition`, `tracking()`, `availableAssets(categoryId)`,
  `letterPdf(id): Promise<Blob>`.
- **Pure helpers in `lib/requisitions.ts`:**
  - `STAGE_LABELS: Record<RequisitionStage,string>`, with these labels: Draft, Department check,
    IT decision, Quotations, Quotation approval, PO draft, PO approval, Awaiting delivery, QC,
    Ready for handover, Closed, Rejected, Cancelled
  - `PUBLIC_STATUS_LABELS`
  - `itemLabel(name, qty)`, giving "Laptop ×2"
- **Nav:**
  - "Requisitions" `/requisitions` (`requisition.create`, `requisition.view_all`,
    `requisition.dept_review`, `requisition.dept_review_any` or `requisition.it_decide`)
  - "Tracking" `/tracking` (`requisition.view_all`)
  - "Categories" `/admin/categories` (`category.manage`)

- [ ] **Step 1:** Write failing tests in `client/lib/requisitions.test.ts` (labels for every stage;
  `itemLabel("Laptop",2) === "Laptop ×2"`). Extend `nav.test.ts`: an employee sees Requisitions,
  and an employee doesn't see Tracking.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Build the categories page on the Departments page pattern: add form,
  list, a classification select, the checklist as one line per item in a textarea,
  Deactivate/Reactivate with ConfirmDialog, and loading, empty and error states.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit` and `npx eslint app components lib`. Expected:
  clean.
- [ ] **Step 5:** `git commit -m "feat(client): requisition data layer, nav, categories admin"`

### Task 7: Client — requisition screens

**Files:**
- Create: `client/app/(app)/requisitions/page.tsx`, `requisitions/new/page.tsx`,
  `requisitions/[id]/page.tsx`
- Create: `client/components/requisitions/{requisition-form.tsx,stage-timeline.tsx,letter-view.tsx,decision-panel.tsx}`
- Create: `client/app/(app)/tracking/page.tsx`

**Screen behaviour:**
- **`/requisitions`:**
  - tabs built from permissions: Mine, Department check, IT decision, All
  - each row: ref (mono, Action Green link), item, department, stage label, days with holder,
    and a sun arc when the row waits for the viewer
  - a "New requisition" primary button when the viewer has `requisition.create`
  - a phone card list below `sm`
- **`/requisitions/new`:**
  - the requester, ID Code, department and designation are shown read-only
  - fields as in D-08, with a category select from `api.categories`
  - buttons: "Save draft" (outline) and "Submit" (primary)
  - field errors shown inline from the 400 message
- **`/requisitions/[id]`:**
  - a letter panel (`letter-view.tsx`) laid out like the PDF, with "Download PDF" (blob download)
    and "Print" (opens the PDF)
  - the stage timeline: holder, entered date, days, exit and note
  - the decision panel, from the `can.*` flags:
    - department approve or reject (reject needs a note)
    - IT decision: three options. From store is disabled when `availableAssets` has fewer than
      `quantity`, and otherwise lets the IT Manager pick exactly `quantity` units. Buy, and Reject
      (needs a note).
    - cancel through ConfirmDialog, with a note field when it is required
  - the requester view: a single status panel ("Approved — your requisition is being processed")
    and no timeline
- **`/tracking`:**
  - columns: Requisition, Item, Stage, With, Days, Total days
  - a ⚠ and a danger tint on Days when stuck
  - sorted by days with the holder, highest first
  - phone cards below `sm`

- [ ] **Step 1:** Write a failing test in `client/lib/requisitions.test.ts` for
  `decisionOptions(can, available, quantity)`. It returns which IT options are enabled: "from
  store" is disabled when `available < quantity`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the helper and the screens. Use `LoadingRows`, `LoadError`,
  `ConfirmDialog`, `FIELD`, `CARD`, `PageHeader`, `SunArc` and `font-mono` references.
- [ ] **Step 4:**
  - Run `npm test`, `tsc` and `eslint`. Expected: clean.
  - Run the browser flow against `assets_test` with the local servers:
    1. the employee drafts, then submits
    2. the department reviewer approves
    3. the IT Manager chooses Buy
    4. the employee sees "being processed"
    5. the tracking board shows the row
  - Check at 375 px too.
- [ ] **Step 5:** `git commit -m "feat(client): requisition list, form, letter view, decisions, tracking board"`

### Task 8: Phase check

- [ ] Run the server's `npm test` and `npm run test:int`, and the client's `npm test`, `tsc`
  and `eslint`. All green.
- [ ] Run impeccable `detect` on the changed client paths; fix whatever is mechanical.
- [ ] Update `docs/05-pilot-plan.md`: mark P1 as built, and list anything deferred.
- [ ] Final whole-branch review (executing-plans final review), then fix the Critical and
  Important findings test-first.
