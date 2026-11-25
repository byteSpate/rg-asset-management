# P5 Reports and Go-live Tooling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:**
- **Reports:** the 8 reports of 01-product-design §8 as a screen, Excel (exceljs) and PDF.
- **Go-live import:** vendors, and existing items with their current holders (D-19), using the
  P0 import machinery.
- **Management digest:** a weekly email.
- **Management dashboard:** charts.

**Architecture:**
- **`modules/reports`:**
  - Each report is a pure function: `(filters, viewer) → ReportTable { title, subtitle, columns,
    rows, totals? }`.
  - One route renders any report as JSON, XLSX or PDF: `GET /api/reports/:key?format=…`.
- **Go-live importers** reuse `core/import` (`ImportSpec`, `runPreview`, `runCommit`) like
  `users.import.ts`.
- **Charts:** the dashboard reads aggregate endpoints and draws with `recharts`, using the design
  tokens.

**Spec:**
- `docs/01-product-design.md` §8 and §9
- `docs/02-architecture.md` (reports, export, import rows)
- `docs/03-decisions.md` D-10, D-16, D-19, D-20, D-29
- `docs/05-pilot-plan.md` P5 row

## Global Constraints

- **Who sees reports:**
  - Every report needs `report.view`.
  - "Purchases by vendor" needs `report.purchase` and `price.view`. Every other report leaves
    out price and vendor columns unless the viewer has `price.view` / `vendor.view`.
- **Reports:**
  1. **`register`:** filters category, status, department (the holder's), holder.
  2. **`holders`:** who has what; one row per open assignment. Filter by department or person.
  3. **`ageing`:** open requisitions. Columns: stage, holder role, days at this stage, days since
     submit. Sorted by the longest wait.
  4. **`warranty`:** ACTIVE items whose warranty ends within 30, 60 or 90 days (the default
     is 30).
  5. **`useful-life`:** ACTIVE items whose useful life ends within N days (default 90), or has
     already ended.
  6. **`purchases`:** POs SENT, PARTIALLY_RECEIVED or RECEIVED in a date range, grouped by
     vendor, with a count and a BDT total.
  7. **`item-history`:** one item; the P4 history page prints it, and the PDF reuses
     `getAssetHistory`.
  8. **`qc`:** passes and fails by vendor in a date range (first inspections only; re-checks are
     not counted).
- **Days and dates:** Dhaka calendar days and Dhaka dates in all outputs. Money is shown as
  "BDT 1,25,000.00" in PDF and as a number cell formatted `#,##0.00` in XLSX.
- **XLSX:** one sheet. Row 1 is the title, row 2 the filters as text, row 4 the headers. Columns
  are auto-width and capped at 50.
- **PDF:** A4 landscape, on the letterhead via `renderLetterhead`, with a "Generated … by …"
  footer.
- **Go-live import** (`import.run`):
  - **Vendors:** Name*, Email*, Contact person, Phone, Address, Trade licence, BIN/VAT. Codes
    come from `nextNumber("VEN")`, and a duplicate name in the file or the database is an
    error.
  - **Items:** Category*, Name*, Brand, Model, Serial, Asset Tag (optional; blank = next
    number), Purchase date, Purchase cost, Vendor (name), Warranty months, Useful life months,
    Location, Holder ID Code, Condition.
    - Rows get `source GO_LIVE_IMPORT`.
    - A holder makes an open assignment with `conditionOut` (default GOOD), `acknowledgedAt` =
      now, and the issue note "go-live import".
    - Serial and tag must be unique in the file and in the database (case-insensitive).
    - The warranty end is computed from the purchase date.
  - All rows or none, in one transaction.
- **Digest:** the `management-digest` job runs on Sundays at 09:00 Dhaka (`0 3 * * 0`). One
  email per week to active MANAGEMENT users, de-duplicated in `ReminderLog` (dueKey = ISO week).
  - Contents: requisitions opened, closed and stuck; items handed over; warranties ending in 30
    days; POs sent (count only, no money).

## Rulings made while planning

- **Ruling:** report 7 (item history) is the existing printable item page, plus a PDF route that
  renders the same history. It isn't a separate tabular report.
- **Ruling:** the digest carries no amounts, even for Management, because notification emails
  never carry prices (P2 review).
- **Ruling:** imported holders are recorded as already acknowledged, because the item has been
  with them for months. The history says "go-live import".

## Review Focus

1. **An Employee or IT Officer calling `/api/reports/purchases`:** 403. Report.view without
   price.view sees no cost column in `register`.
2. **An item import with a serial that differs only in case from an existing one, or a holder
   ID Code that doesn't exist or is inactive:** an issue on that row, and nothing is imported.
3. **An import with no Asset Tag column:** tags continue the AST series and never collide with
   QC-created tags.
4. **XLSX money cells:** numbers, not text, so totals work in Excel.
5. **An ageing report on a requisition with no open stage entry (closed):** it's left out.

---

### Task 1: Report functions (8) with permission shaping. Tests per report and Focus 1, 5.
### Task 2: Renderers (XLSX and PDF) and the route. Tests: XLSX cell types (Focus 4) and the PDF HTML escaping.
### Task 3: Go-live importers (vendors, items) and routes. Tests: Focus 2 and 3, holder assignment, and all-or-nothing.
### Task 4: Management digest job and dashboard aggregates. Tests: the weekly de-duplication and that the digest contains no money.
### Task 5: Client
- **Reports page:** pick a report, set the filters, preview the table, download XLSX or PDF.
- **Admin import page:** items and vendors (reuses the users import UI).
- **Management dashboard charts.**
- **Browser check.**

### Task 6: Phase check and final review.
