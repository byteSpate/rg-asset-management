# SRS v1.3 vs HR-MNG-V1 asset module — drift analysis

Date: 2026-11-22 · Sources: `Rising_Group_Asset_Management_SRS_v1.3_Simple.pdf` (9 Nov 2026),
`HR-MNG-V1/server/prisma/schema.prisma` (asset models ~L1300–1705),
`HR-MNG-V1/server/src/modules/asset/*`, `docs/features/asset-register.md`.

> `asset-register.md` is stale (dated 2026-08-07). It says recoveries and depreciation are
> "phase 2, not built". The code has `asset.recoveries.ts`, `asset.capitalise.ts`, `asset.value.ts`
> and a `depreciation/` module. It also says the requester's reporting manager approves, but the
> routes now allow only `SUPER_ADMIN` (ADR-0002). **Go by the code, not the doc.**

## 1. Where they line up (worth porting)

| SRS | HRMS today | Notes |
|---|---|---|
| Every item has its own Asset Tag | `Asset.assetTag` unique, from `IdCounter` key `AST` (`BS-AST-00042`) | Change the prefix for Rising Group. A tag exists from creation, so "no handover without a tag" holds as long as items can only be created after QC. |
| Who had it, with dates; history never deleted | `AssetAssignment` is append-only (rows are closed, never edited), with a partial unique index so only one row is open | The strongest part. Port as is. |
| Handover / return / hand to someone else | `assign`, `return`, condition out/in, condition photos | Port as is. |
| Employees never see prices or vendors | `asset.access.ts` leaves `purchaseCost` and `vendor` out of staff responses | Same pattern, but it must also cover quotations and POs. |
| Every step records who did it and when | `AuditLog` + the `event` module + `decidedBy/orderedBy/fulfilledBy` fields | Port, then extend to every new step. |
| Reject must show a reason | Rejecting needs a non-empty `decisionNote` | Matches. |
| Retire | `lifecycle = RETIRED`, note required | Matches. HRMS also has `LOST`. |
| Reports in PDF + Excel | `asset.export.ts` (has `pdfHeader`) + exceljs | Partial. Needs SRS-specific reports (requisition ageing, warranty). |
| Email alerts | `notification.mailer.ts` + `templates/email.ts` | The setup can be reused. The templates are new. |
| Store list | Derived status `AVAILABLE` (`asset.status.ts`) | Matches: "in store" = AVAILABLE. |

## 2. In the SRS, missing or different in HRMS (new work)

| # | SRS requirement | HRMS state | Size |
|---|---|---|---|
| D1 | **Requisition letter**: fixed form → printable/downloadable letter | `AssetRequest` holds only `reason` plus a category. No letter or PDF. | M |
| D2 | **Two-step approval**: department/HR check → IT Manager decides | One decision, Super Admin only (ADR-0002) | M |
| D3 | **Who holds the requisition now, and for how many days**, at each step | `computeRequestStage` works out a stage and there is a `/timeline` endpoint, but there is no record of who holds it at each step and no day count | M |
| D4 | **Employee view stops after the IT Manager decides**: they only see "being processed" | Stage is shown to the requester (ORDERED, etc.) | S |
| D5 | **Approved vendor list**, editable only by the IT Manager or approved managers | `Asset.vendor` is free text. `Supplier` exists, but it belongs to finance/AP (`SupplierBill`, payments) and is not linked to `Asset` | M |
| D6 | **Quotations**: collect vendor prices, choose and approve the best offer | Nothing. `ORDERED` + `orderNote`, and by design no cost on the request | L |
| D7 | **Purchase Order** generated, approved, emailed to the vendor | Nothing (`CustomerPo` is the sales side) | L |
| D8 | **Goods receipt + invoice/PO photo scanning (OCR)**, then the officer checks and saves | Only an `INVOICE` attachment upload | L (needs an OCR provider) |
| D9 | **QC/QA gate**: an item enters the store only after passing; a failed item goes back to the vendor | Nothing. HR creates assets directly as `IN_SERVICE` | M |
| D10 | Store skip: if the item is in stock, skip steps 4–7 and the IT Officer hands it over | `fulfil` assigns an existing asset. Close, but there is no fork into the procurement branch | S |
| D11 | **Warranty remaining + reminder** before expiry | Only the `warrantyExpiry` date. No job or reminder | S–M |
| D12 | **Useful life per item, set by the IT Manager** | `AssetCategory.usefulLifeMonths` is per category | S (per-item override, category as default) |
| D13 | **Employee leaves → their items go back to the store as "not given to anyone"** | `asset.exit.ts` only warns. Assignments stay open until someone returns the items | S, but needs a "user deactivated" trigger in a standalone app |
| D14 | **10 roles** (Employee, HR/Dept, IT Manager, IT Officer, Procurement, Store, QC/QA, Finance, Management, Sys Admin) plus a **per-user "what they can see" setting** | 5 HR-shaped roles, fixed `requireRole` lists | M (permission model) |
| D15 | Management dashboard: every requisition, its current holder, days waiting | Nothing like it | M |
| D16 | Every user has a unique **ID Code** | `Employee.employeeCode` lives in the HR module | S |
| D17 | Scope = **IT items** | HRMS has IT/NON_IT categories plus stationery/supplies (`tracksIndividually=false`) | Decide |

## 3. In HRMS, not in the SRS (drop, or park)

| HRMS feature | Coupled to | Recommendation |
|---|---|---|
| Recoveries (NOT_RETURNED/DAMAGED/LOST → payroll deduction / settlement) + `asset.sweep.ts` | `PayrollAdjustment`, `Settlement`, payroll runs | **Drop** |
| Capitalise / pay / dispose journals | `Journal`, `postSystemJournal`, ledger | **Drop** |
| Depreciation runs + book value | `DepreciationRun`, `Journal` | **Park**. SRS §8 leaves "value left" undecided. `depreciation.compute.ts` is pure and easy to bring back later |
| Multi-currency + frozen FX | payroll `Currency` enum | Drop, or keep a single currency, unless Rising buys in USD |
| REPAIR and RETURN request kinds, `AssetRepair` | none | **Ask the client.** The SRS never mentions repairs, but they will need them |
| Employee acknowledgement of receipt | none | Keep (cheap, and supports "who has it") |
| Bulk import (`asset.import.ts` + `utils/import` kernel) | `Department` (creates them) | Keep for loading data at go-live. Not in the SRS, but needed |
| Reporting-manager approval routing | `Employee.reportingManagerId` | Replace with the D2 department → IT Manager chain |

## 4. Coupling to cut when extracting

The asset module imports from: `auth`, `employee` (`Employee` is the holder), `department`,
`event`, `media` (Cloudinary), `payroll/money` (`dec`, `round2`, `toMoneyString`),
`utils/audit`, `utils/import`, `config/prisma`, plus Prisma relations to `Employee`,
`Department`, `Journal`, `PayrollAdjustment`, `Settlement`, `IdCounter`, `AuditLog`.

The biggest decision in a standalone app is **where people come from**. HRMS custody points at
`Employee`. Standalone, you need your own `User`/`Person` table (with ID Code, department, active flag).
Then choose: manage people in-app, or sync them from HRMS/AD. The choice decides how D13
(employee leaves) gets triggered.

## 5. Open questions for Rising Group (SRS §8 + gaps found here)

1. Warranty reminder: how many days before expiry, and who receives it? (SRS §8)
2. Requisition form fields and letter layout/letterhead? (SRS §8)
3. Useful life: time left only, or value left too? (SRS §8, decides whether depreciation comes back)
4. Repairs and returns: in scope? (not in the SRS, built in HRMS)
5. IT items only, or furniture/consumables too?
6. Where do users/employees/departments come from: managed in-app, or synced from HR/AD?
7. Does "best offer approved" (step 4) need the IT Manager, Management or Finance? Is there a price threshold?
8. Does the PO need approval before it is emailed? By whom?
9. OCR: which provider is acceptable (cloud vs on-prem), and which invoice formats/languages?
10. Single currency (BDT)?
11. Asset Tag and ID Code format/prefix?
12. "Sys Admin sets what each person can see": fixed roles, or per-user permission toggles?
