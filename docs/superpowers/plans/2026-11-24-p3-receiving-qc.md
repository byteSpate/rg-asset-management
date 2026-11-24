# P3 Receiving and QC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a sent PO is delivered and its items enter the store:
1. The Store Officer records a delivery against the PO (a GRN), on a phone or a PC. They
   photograph the invoice; the browser reads the invoice number, date, total and serials with
   Tesseract.js and fills them in for checking.
2. Each unit waits for QC. The QC Officer passes or fails it against its category checklist.
3. A pass creates the Asset with its Asset Tag (`RG-AST-00001`), warranty and useful life, and
   reserves it for the requisition. A fail returns the unit to the vendor, and the PO waits for
   a replacement.
4. Tag labels print as a PDF with a QR code.

**Architecture:**
- **Server modules:** `receiving` (GoodsReceipt, ReceivedUnit, OcrResult) and `qc`
  (QcInspection, which creates the Asset).
- **Requisition stage:** recomputed after every receive or inspect, by the rule in
  02-architecture §4 (Receiving and QC with partial deliveries), through a new machine action
  `recompute`.
- **OCR:** never runs on the server. The client runs Tesseract.js and a pure
  `parseInvoiceText(text, po)`; the server only stores what was read.
- **Labels:** server-side PDF with the `qrcode` package.

**Tech Stack:** as before, plus `tesseract.js` (client) and `qrcode` (server).

**Spec:**
- `docs/01-product-design.md` §4 (steps 6 and 7), §9, §10 (rules 6–8)
- `docs/02-architecture.md` §3 (Receiving, OCR and QC; Items and custody), §4, §6 (OCR, QR and
  labels)
- `docs/03-decisions.md` D-11, D-14, D-19, D-20, D-21, D-25, D-27
- `docs/05-pilot-plan.md` §5 (the OCR target)
- `DESIGN.md`

## Global Constraints

- **GRN:** `GRN-<Dhaka year>-0001` via `nextNumber(tx, "GRN")`.
- **Asset Tag:** `<format.assetTagPrefix>-00001` via `nextNumber(tx, "AST")`, one global series.
- **Receiving** needs `receiving.manage`, and the PO's status must be `SENT` or
  `PARTIALLY_RECEIVED`.
  - Units received ≤ outstanding, where outstanding = PO quantity − units received + units failed.
  - For a category with `requiresSerial`, each unit needs a serial. Serials must be unique among
    received units and assets, compared trimmed and upper-cased.
- **Invoice fields** (`invoiceNo`, `invoiceDate`, `invoiceTotal`) are optional. The invoice photo
  is optional when file storage isn't configured, and required when it is.
- **QC** needs `qc.inspect`. The submitted checklist must contain exactly the category's
  checklist items, each with `ok: boolean`.
  - `result: PASS` needs every item ok.
  - `result: FAIL` needs a note of at least 3 characters.
  - A unit is inspected once while it's AWAITING_QC; a later re-check is P4 (D-28).
- **A QC pass creates the Asset in the same transaction.** Its fields:
  - `source: QC_PASSED`, `receivedUnitId`
  - `vendorId` and `purchaseCost` (the PO line's unit price)
  - `purchaseDate` = the receipt date
  - `warrantyMonths` = the quotation's warranty, else the category default
  - `warrantyStart` = the receipt date, and `warrantyEnd` from those
  - `usefulLifeMonths` = the category default, unconfirmed (the IT Manager confirms in P4)
  - `reservedForRequisitionId` = the requisition
- **Stage recompute** (exact order, 02 §4):
  1. If passed units = quantity → AWAITING_HANDOVER (IT_OFFICER).
  2. Else, if any unit is AWAITING_QC → QC (QC).
  3. Otherwise → AWAITING_DELIVERY (STORE).

  A new stage entry opens only when the stage changes (exit `ADVANCED`).
- **PO status after a receive:** `RECEIVED` when received − failed = quantity, otherwise
  `PARTIALLY_RECEIVED`.
- **Who can see what:**
  - **Prices:** `invoiceTotal`, `purchaseCost` and any PO amounts need `price.view` (D-20). QC
    sees units, serials and the checklist only.
  - **The invoice photo URL** needs `receiving.manage` or `price.view` (D-21), and the
    `publicId` must sit in `rg-assets/invoice/<receiptId>/<uploaderId>/`.
- **Requisition access:** `viewLevel` extends to `receiving.manage` from AWAITING_DELIVERY on,
  and to `qc.inspect` from QC on.
- **Waiting for me:**
  - each PO in SENT/PARTIALLY_RECEIVED → `receiving.manage` ("Receive delivery")
  - each unit AWAITING_QC → `qc.inspect` ("QC check")
- **Labels:** A4 sheet, 3 × 8 labels. Each label has the tag in large mono text, the item name,
  and a QR code encoding `${APP_URL}/assets/<id>`. Routes:
  - `GET /api/assets/:id/label.pdf`
  - `GET /api/receipts/:id/labels.pdf`

  Both need `asset.view_all`, `receiving.manage` or `qc.inspect`.
- **Never delete:** triggers on GoodsReceipt, ReceivedUnit, QcInspection and OcrResult. No
  UPDATE on QcInspection. A ReceivedUnit's status may change only from AWAITING_QC.

## Rulings made while planning

- **Ruling:** Tesseract.js loads its English trained data from its default CDN for now, not
  from `client/public/tessdata/`. Bengali is left out.
  - **Why:** fetching and committing the language files is a download I don't make without the
    user's OK. Invoices to Rising are in English. `ben` would add about 10 MB to every phone's
    first scan.
  - **Go-live step:** copy `eng.traineddata.gz` into `client/public/tessdata/` and set
    `langPath`.
  - **Cost if wrong:** the first scan needs internet access to the CDN.
- **Ruling:** the invoice photo is optional when Cloudinary isn't configured (local dev and an
  unconfigured staging), and required otherwise.
  - **Why:** receiving must not be blocked by file storage being down. The QC and asset flow
    doesn't depend on the photo.
- **Ruling:** `recompute` is a machine action allowed only between AWAITING_DELIVERY, QC and
  AWAITING_HANDOVER, and only the receiving and QC services call it.

## Review Focus

1. **Two receives racing on the last outstanding unit** (two Store phones). The total received
   never exceeds the PO quantity; the second gets 409. Test in Task 2.
2. **The same serial typed twice in one delivery**, or one already in the store. 400 naming
   `units.<i>.serialNumber`, and nothing is stored. Test in Task 2.
3. **QC of a unit already inspected, or two QC officers at once.** One inspection, one Asset,
   and the second gets 409. Test in Task 3.
4. **A failed unit, then a replacement delivery, then a pass.** The requisition ends in
   AWAITING_HANDOVER only once every unit has passed, and the PO is RECEIVED. Test in Task 3.
5. **QC Officers and Employees fetching a receipt or asset.** No `invoiceTotal`,
   `purchaseCost` or vendor. Test in Task 2/3 (serializers).

---

### Task 1: Schema, migration and the recompute rule

**Files:**
- `server/prisma/schema.prisma`
- `server/prisma/migrations/0005_receiving_qc/migration.sql`
- `server/src/modules/requisitions/requisition.machine.ts` (+ `recompute`, `nextReceivingStage`)
- tests

**Produces:**
- **Models:** `GoodsReceipt`, `OcrResult`, `ReceivedUnit` (`UnitStatus { AWAITING_QC PASSED
  FAILED_RETURNED }`) and `QcInspection` (`QcResult { PASS FAIL }`), as in 02 §3.
- **`Asset` columns:** `receivedUnitId @unique`, `vendorId`, `purchaseCost Decimal(14,2)`,
  `purchaseDate`, `warrantyMonths`, `warrantyStart`, `warrantyEnd`, `usefulLifeMonths`,
  `usefulLifeConfirmedBy`, `usefulLifeConfirmedAt` (all nullable).
- `nextReceivingStage({ quantity, passed, awaitingQc }): "AWAITING_HANDOVER" | "QC" | "AWAITING_DELIVERY"` (pure).
- `transition(stage, "recompute")` is allowed only among the three receiving stages; the target
  is given by the caller. `moveStageTo(tx, reqId, target, actorId)` lives in
  `requisition.service.ts`.

- [ ] **Step 1:** Failing tests:
  - a `nextReceivingStage` table:
    - (2,2,0) → AWAITING_HANDOVER
    - (2,1,1) → QC
    - (2,1,0) → AWAITING_DELIVERY
    - (2,0,0) → AWAITING_DELIVERY
  - schema int tests:
    - deleting a GoodsReceipt throws
    - updating a QcInspection throws
    - changing a PASSED unit's status throws
- [ ] **Steps 2–4:** RED, implement, GREEN.
- [ ] **Step 5:** Commit.

### Task 2: Receiving (GRN, units, OCR record, invoice photo)

**Files:** `server/src/modules/receiving/{receiving.service.ts,receiving.serialize.ts,receiving.routes.ts,receiving.validators.ts,*.test.ts}`

**Produces:**
- `receive(poId, actorId, { invoiceNo?, invoiceDate?, invoiceTotal?, invoice?: {publicId,fileName,bytes,format}, ocr?: { rawText, extracted, durationMs }, units: {serialNumber?, brand?, model?}[] })`
  - Locks the PO row, checks outstanding, creates the GRN and the units (AWAITING_QC), and the
    OcrResult when given.
  - Moves the PO status, recomputes the stage, and notifies the `qc.inspect` holders.
- `listAwaitingDelivery(viewerId)`
- `getReceipt(id, viewerId)`
- `receivingFileUrl(id, viewerId)`
- **Routes:**
  - `GET /api/receiving` (POs to receive)
  - `GET /api/receiving/po/:poId` (PO summary for the receive form: lines, outstanding, category
    `requiresSerial`, and amounts only with `price.view`)
  - `POST /api/receiving/po/:poId`
  - `GET /api/receipts/:id`
  - `GET /api/receipts/:id/invoice-url`

- [ ] **Step 1:** Failing tests:
  - receive 1 of 2 → GRN `GRN-<year>-0001`, the PO is PARTIALLY_RECEIVED, the requisition is in
    QC, and QC is notified
  - receive more than outstanding → 409
  - Focus 1: two concurrent receives of the last unit → one 409
  - Focus 2: a duplicate serial in one delivery or against an existing asset → 400 naming the
    unit
  - a serial is required for a `requiresSerial` category
  - Focus 5: the receipt serializer drops `invoiceTotal` without `price.view`
  - an OcrResult is stored with `provider: "tesseract.js"`
- [ ] **Steps 2–4:** RED, implement, GREEN.
- [ ] **Step 5:** Commit.

### Task 3: QC and asset creation

**Files:** `server/src/modules/qc/{qc.service.ts,qc.routes.ts,qc.validators.ts,*.test.ts}`; `server/src/modules/assets/{asset.serialize.ts,asset.tag.ts,*.test.ts}`

**Produces:**
- `inspect(unitId, actorId, { checklist: {item, ok, note?}[], result, note? })`
  - **PASS:** creates the Asset with the next tag, reserved for the requisition.
  - **FAIL:** the unit becomes FAILED_RETURNED.
  - Then recomputes the stage and notifies:
    - PASS → `assignment.manage` ("ready for handover") once every unit has passed
    - FAIL → `po.manage` and `receiving.manage` ("replacement needed")
- `qcQueue(viewerId)`
- `serializeAsset(a, perms)`: tag, category, name, brand, model, serial, warranty dates, useful
  life, lifecycle, and the reservation. `purchaseCost` and vendor only with `price.view`.
- `formatAssetTag(prefix, n)`, giving "RG-AST-00001".
- **Routes:**
  - `GET /api/qc` (the queue)
  - `GET /api/qc/units/:id`
  - `POST /api/qc/units/:id`

- [ ] **Step 1:** Failing tests:
  - `formatAssetTag("RG-AST", 1) === "RG-AST-00001"`
  - a checklist with a missing or extra item → 400
  - PASS with any item not ok → 400
  - FAIL without a note → 400
  - pass → the asset has tag `RG-AST-00001`, its warranty end = receive date + 12 months, and
    it's reserved
  - Focus 3: inspecting twice, or concurrently → one asset and one 409
  - Focus 4: deliver 2 → pass 1, fail 1 → the stage is AWAITING_DELIVERY and outstanding is 1 →
    deliver 1 → pass → AWAITING_HANDOVER, the PO RECEIVED, and IT Officer notified
  - Focus 5: the asset serializer has no `purchaseCost` for QC
- [ ] **Steps 2–4:** RED, implement, GREEN.
- [ ] **Step 5:** Commit.

### Task 4: Labels PDF

**Files:** `server/src/modules/assets/{asset.labels.ts,asset.labels.test.ts,asset.routes.ts}`; add `qrcode` + `@types/qrcode`.

- [ ] **Step 1:** Failing test:
  - `renderLabelSheet([{tag, name, url}])` returns HTML containing the tag, the name, and an
    `<img src="data:image/png;base64,...">` QR per label
  - 25 labels → 2 pages (`page-break`)
  - the text is escaped
- [ ] **Steps 2–4:** RED, implement (A4, 3 × 8 grid, 70 × 37 mm cells), GREEN; add the routes.
- [ ] **Step 5:** Commit.

### Task 5: Client — receiving with invoice scan, QC, labels

**Files:**
- `client/lib/ocr/parse-invoice.ts` (+ test): `parseInvoiceText(text, { expectedTotal?, quantity }) → { invoiceNo?, invoiceDate? (YYYY-MM-DD), total?, serials: string[] }`.
  - The rules are label-based: `Invoice No|Inv No|Bill No`, `Date` with dd/mm/yyyy, dd-mm-yyyy
    or `24 Nov 2026`, `Total|Grand Total|Net Payable` with BDT/Tk/৳ amounts, and `S/N|Serial|SN`.
  - At most `quantity` serials.
- `client/lib/ocr/run-ocr.ts`: a dynamic `import("tesseract.js")`, `recognize(file, "eng")`,
  returning `{ text, durationMs }`. Never on the main bundle path.
- `client/app/(app)/receiving/page.tsx`: the POs to receive.
- `client/app/(app)/receiving/[poId]/page.tsx`:
  - a photo input (`accept="image/*" capture="environment"`) with a preview
  - "Read the invoice" runs the OCR and fills the fields, with a sun-tint "check this" outline
    on auto-filled fields
  - one row per unit, with serial, brand and model inputs
  - when media is configured, the upload uses `/api/uploads/sign`
  - after saving: a link to "Print labels" once units pass, and to the GRN
- `client/app/(app)/qc/page.tsx` (queue) and `qc/[unitId]/page.tsx`:
  - checklist toggles as 44 px rows
  - Pass, or Fail with a required note
  - on pass, show the new Asset Tag and a "Print label" button
- **Nav:** "Receiving" (`receiving.manage`) and "QC" (`qc.inspect`).
- **Tests:** the parse-invoice fixtures:
  - three realistic invoice texts (a typical Dhaka computer shop layout, one with "Tk." and "/-",
    one with serials as a column)
  - the expected fields
  - a garbage text gives empty fields
  - serials are de-duplicated and capped at the quantity

- [ ] **Steps:** RED, implement, GREEN.
- [ ] **Browser check:**
  1. Continue the P2 flow (PO SENT).
  2. The Store receives 2 units at 375 px. The photo input renders and manual entry works.
  3. QC passes 1 and fails 1.
  4. The Store receives the replacement.
  5. QC passes it.
  6. The requisition is "Ready for handover", and the label PDF renders.
- [ ] **Commit.**

### Task 6: Phase check

- [ ] Run all suites, detect, mark P3 built, run the final review, fix Critical and Important
  findings test-first.
