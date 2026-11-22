# 04 — HRMS reuse map

Status: draft · 2026-11-22 · Source: `/home/reza/byteSpate/HR-MNG-V1` (read-only, D-03)

What each label means:
- **Copy**: bring it over as is. Only imports and names change.
- **Adapt**: bring it over and change the logic as described.
- **Pattern**: don't copy code. Write new code in the same shape.
- **Drop**: leave it behind.

Copy each file **together with its `*.test.ts`**, and get the tests passing in the new repo before
changing anything. Then the tests prove the copy works, and the adaptation starts from a known-good state.

## Server — infrastructure

| HRMS path | Use | Change |
|---|---|---|
| `server/src/config/env.ts`, `prisma.ts`, `cors.ts` | Copy | Trim env to: DB, JWT, SMTP, Cloudinary, OCR key, MAIL_MODE, CLIENT_ORIGIN |
| `server/src/middleware/requireAuth.ts`, `errorHandler.ts`, `authRateLimit.ts`, `compress.ts` | Copy | — |
| `server/src/middleware/requireRole.ts` | Drop | Replaced by `requirePermission` |
| `server/src/middleware/requireSalesPermission.ts` | Pattern | Becomes `requirePermission(key)` over `UserPermission` + role defaults |
| `server/src/modules/auth/*` (login, refresh, sessions, invite, password reset, email change) | Adapt | Remove the `Employee`/`salesRole` coupling. The token carries `role` + `departmentId`. `/me` returns effective permissions |
| `server/src/modules/auth/user.*` | Adapt | Add idCode, department, deactivate (→ D-13 auto-return), permission overrides |
| `server/src/modules/department/*` | Adapt | Strip HR fields (head count, payroll links). Keep name/code/active |
| `server/src/utils/audit.ts` | Copy | — |
| `server/src/modules/event/*`, `modules/notification/*` | Copy | New event kinds and recipient rules (`notification.recipients.ts`) |
| `server/src/utils/mailer.ts` + `templates/email.ts` + `templates/brand/` | Adapt | Add `MAIL_MODE` redirect, attachment support for the PO PDF, Rising Group branding |
| `server/src/utils/pdf.ts`, `pdf.brand.ts` | Adapt | Switch to `puppeteer-core` + `@sparticuz/chromium` for Vercel. Drop the shutdown-signal handling and the Heroku `executablePath` workaround. Rising letterhead |
| `server/src/utils/export/*` | Copy | — |
| `server/src/utils/import/*` (the preview/commit kernel) | Copy | **Comes over in P0** for the staff Excel import (D-16). Reused later for vendors and the existing item register |
| `server/src/modules/media/*` | Adapt | Keep the Cloudinary provider and signed delivery URLs. Replace the multer server upload (`media.upload.ts`) with signed **direct browser uploads**, because of Vercel's 4.5 MB body limit (D-30). Add an owner-scoped check to the signed-URL handler (D-21) |
| `server/src/middleware/authRateLimit.ts` | Adapt | Keep `express-rate-limit`'s interface, with a Postgres-backed store (`RateLimitBucket`) instead of memory (D-31) |
| node-cron usage | Drop | Becomes Vercel Cron → `/api/jobs/*` with `CRON_SECRET` |
| `server/src/utils/dates.ts`, `csv.ts`, `limiter.ts`, `actors.ts` | Copy | — |
| `server/src/utils/month-lock.ts`, `referenceUsage.ts` | Drop | Payroll/accounting only |
| `IdCounter` model + its helper | Copy | Add a yearly key (`REQ-2026`) |
| `server/src/apiDocs/{index.ts, openapi.ts}` (+tests) | Adapt | `roles` metadata becomes `permissions` (read from `requirePermission`). Add request-body schemas from `validate(schema)`. Path `/api/docs` and `/api/docs/openapi.json`. The servers list uses `APP_URL` (no hard-coded Heroku URL) |
| `docker-compose.yml` | Adapt | Local development only, with a Postgres service added. Deploys go to Vercel |
| server/client `Dockerfile` | Drop | Not needed on Vercel |

## Server — asset module

| HRMS path | Use | Change |
|---|---|---|
| `asset/asset.status.ts` | Adapt | Statuses: RETIRED > IN_USE > RESERVED > IN_STORE. Drop LOST and IN_REPAIR |
| `asset/asset.assignments.ts` (+test) | Adapt | `Employee` becomes `User`. This is real work, not a rename: about 17 references, including the FK, `employeeCode` lookups, `employmentStatus` guards, and the reporting-manager scoping. Add `requisitionId` and `returnReason`. Keep the optional-`tx` signature, the one-open-row partial index and the acknowledgement |
| `asset/asset.access.ts` (+test) | Adapt | Role lists become permission keys (`price.view`, `vendor.view`, `asset.view_all`) |
| `asset/asset.service.ts` | Adapt | Remove the create-asset endpoint (assets come from QC, D-19). Keep update, search, filters, retire. Remove the ledger fields |
| `asset/asset.validators.ts` | Adapt | Same zod style, new fields |
| `asset/asset.media.ts` | Copy | Attachment kinds: PHOTO, INVOICE, QUOTATION, PO_PDF, CONDITION_OUT/IN, QC_PHOTO |
| `asset/asset.import.ts` (+test) | Adapt | Go-live import only. Holder resolved by `idCode`. Sets `source = GO_LIVE_IMPORT` |
| `asset/asset.export.ts` | Adapt | Basis for the register report |
| `asset/asset.categories.seed.ts` | Adapt | IT **and non-IT** categories (D-25), keeping `classification`. Drop the untracked supplies (stationery). Add `qcChecklist` and `defaultWarrantyMonths` |
| `asset/asset.events.ts` | Pattern | New event names |
| `asset/asset.stage.ts` | Pattern | The visibility mapping (employee sees PROCESSING) follows its pure-function style. The stage itself becomes stored (D-04) |
| `asset/asset.requests.ts` (+test) | Pattern | Its guards (no self-approval, note required to reject, 409 on a second decision, cancel while pending) carry over into `requisition.machine.ts`. The table and flow are new |
| `asset/asset.repairs.ts` | Drop for now | Port on request (D-25) |
| `asset/asset.recoveries.ts`, `asset.sweep.ts`, `asset.exit.ts` | Drop | Payroll/settlement (exit is replaced by D-13) |
| `asset/asset.capitalise.ts`, `asset.value.ts` | Drop | Ledger |
| `depreciation/*` | Drop (park) | `depreciation.compute.ts` is pure, so it can come back if useful-life value is wanted (D-10) |
| `supplier/*` | Pattern | The Vendor module borrows the import/export shape. The model is new: it's not finance AP |
| `supplierBill/supplierPayment.pdf.ts` | Pattern | A reference for PO PDF layout code |

## Server — brand new (no HRMS source)

`requisitions` (form, letter PDF, machine, stage history), `quotations`, `purchaseOrders` (PDF,
approval, send/resend, PoDispatch), `receiving` (GRN, units), `ocr` (browser Tesseract.js +
`parseInvoiceText` rules; the server only stores `OcrResult`), `qc`, `warranty` (job + ReminderSent), `reports` (ageing, warranty, purchases, QC),
`dashboard` ("waiting for me", tracking board), `settings`, the never-delete triggers.

## Prisma schema

| HRMS model | Use |
|---|---|
| `User`, `RefreshToken`, `PasswordResetToken`, `EmailChangeRequest` | Adapt (02-architecture §3) |
| `Department` | Adapt (trim) |
| `AssetCategory`, `Asset`, `AssetAssignment` | Adapt |
| `AssetAttachment` | Replace with the generic `Attachment` (owner type + owner id, 02-architecture §3). Keep its Cloudinary `publicId` approach |
| `AuditLog`, `Event`, `Notification`, `EmailDispatch`, `IdCounter` | Copy |
| `AssetRequest`, `AssetRepair`, `AssetRecovery`, `DepreciationRun`, `AssetDepreciation` | Drop |
| `Employee`, payroll, settlement, journal, supplier and sales models | Drop |
| Hand-written SQL: the partial unique index on open assignments, CHECK constraints | Copy, plus new ones: one open stage entry, one selected quotation, never-delete triggers |

Migrations: start a **fresh** migration history (`0001_init`). Don't copy HRMS migrations. Follow the
HRMS non-interactive migration recipe in `HR-MNG-V1/CLAUDE.md` (`migrate diff` → `migrate deploy`).

## Client

| HRMS path | Use | Change |
|---|---|---|
| `client/components/ds/*` (design system) | Copy | Rising Group brand colours/logo |
| `client/components/ui/*` (base-ui wrappers), Tailwind config, `components.json` | Copy | — |
| `client/lib/api/*`, `lib/auth/*`, `proxy.ts` (auth middleware) | Adapt | Role routes become permission-driven navigation. One app shell with a "Waiting for me" home, not 5 dashboards |
| `client/components/notification(s)/*` | Copy | — |
| `client/components/import-export/*` | Copy | — |
| `client/components/asset/assign-dialog.tsx`, `return-dialog.tsx`, `attachment-gallery.tsx`, `holdings-card.tsx`, `asset-detail.tsx`, `import-wizard.tsx` | Adapt | Become the handover, return, gallery, My items, Item history and Go-live import screens |
| `client/components/asset/request-dialog.tsx`, `request-detail.tsx`, `fulfil-dialog.tsx` | Pattern | Replaced by the requisition form/letter and the IT decision screen |
| `client/components/asset/recover*`, `dispose-dialog.tsx`, `exit-checklist-panel.tsx`, `repair-dialog.tsx`, `receive-repair-dialog.tsx`, `my-recoveries.tsx` | Drop | — |
| `client/app/(dashboard)/<role>/assets/*` | Drop | New route tree per section (requisitions, quotations, pos, receiving, qc, items, vendors, reports, admin) |
| `client/lib/money.ts` | Copy | BDT formatting |

## Known HRMS issues not to carry over

- **EC-1**: the register's status filter had no effect. Write a test for the filter in the new app.
- **EC-14**: attachment URLs had no owner scoping. Fixed by D-21.
- **EC-16**: out-of-range dates were silently rolled over by the importer. Validate strictly.
- `docs/features/asset-register.md` is stale (00-drift note). Don't use it as a spec.

## Fix log (fixes made to copied code that HRMS may want back)

| Date | File | Fix |
|---|---|---|
| — | — | — |
