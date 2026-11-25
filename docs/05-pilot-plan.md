# 05 — Build and pilot plan

Status: draft · 2026-11-22

## 1. Build phases

Each phase ends with something Rising Group could click through on staging. The estimates are working
days for one developer working with AI help, and they assume the HRMS code copies as planned.
**The phases, the order, and the go-live date still need agreement** (§6).

| Phase | Delivers | Main sources | Est. |
|---|---|---|---|
| **P0 Foundation** | Repo, two Vercel projects + preview/staging DB, CI with migrate step, a PDF smoke test on Vercel (Chromium in a function); staff Excel import; auth (login, invite, reset); users with ID Code; departments; roles + permission overrides; settings; audit/events/notifications/mailer; app shell with "Waiting for me" | HRMS infra (Copy/Adapt) | 4–5 |
| **P1 Requisitions** ✅ built 2026-11-24 (branch `p1-requisitions`) | Form → letter PDF; dept check; IT decision (from store / buy); stage history; employee "processing" view; tracking board; cancel | New + HRMS request guards | 4–5 |
| **P2 Buying** ✅ built 2026-11-24 (branch `p2-buying`) | Vendor list; quotations + comparison; quote approval; PO draft/PDF/approval; email to vendor, send/resend log | New | 4–5 |
| **P3 Receiving and QC** ✅ built 2026-11-25 (branch `p3-receiving-qc`) | GRN with invoice photo; OCR scan + review; partial deliveries; QC checklist pass/fail; Asset Tag creation; reserve; tag label PDF with QR | New + HRMS media | 4–5 |
| **P4 Item life** ✅ built 2026-11-25 (branch `p4-item-life`) | Handover / acknowledge / return / reassign; item history page; warranty + useful life; leaver auto-return and deactivation guard; retire; corrections (D-28); reminder and stuck jobs | HRMS assignments/status/access (Adapt) | 4–5 |
| **P5 Reports and go-live tooling** ✅ built 2026-11-25 (branch `p5-reports-golive`) | 8 reports PDF/XLSX; go-live import (users, vendors, existing items with holders); Management digest | HRMS export/import (Copy) | 3 |
| **P6 Hardening** ✅ built 2026-11-25 (branch `p6-hardening`) | Per-role permission test sweep; never-delete triggers verified; full flow tests (4 branches); Playwright smoke test; staging rehearsal with `MAIL_MODE=redirect`; backup/restore drill | — | 3 |

Total ≈ **26–31 working days** before pilot day 1. If the date is tight, P5 reports (other than the
register and tracking) and part of P6 can ship during pilot week 1. P1–P4 can't, because the
flow has to be complete on day 1. The riskiest part is P3 (OCR accuracy on real
Rising invoices). Get **10–20 real sample invoices** from Rising in P0, so the scanner can be tested early.

**P1 notes (2026-11-24).** Built: categories (6 defaults), requisition form → REQ number at submit,
letter on screen and as PDF, department check with HR fallback (D-05), IT decision (from store /
buy / reject), cancel, stage history, "Waiting for me" queues, tracking board, employee
"being processed" view. Deferred to later phases: the letter PDF still uses the text letterhead
(Rising's letterhead is a go-live item); "from store" only excludes reserved units until P4 adds
assignments; the "stuck" digest and nudges arrive with the P4 jobs.

**P2 notes (2026-11-24).** Built: vendor list (V-0001), quotations with side-by-side comparison
(lowest total highlighted), choose + IT Manager approval, PO drafted from the approved quotation
(PO-2026-0001), PO approval, one-shot email with the PDF to the vendor (Procurement in CC), retry
after a failed send, recorded resend, reopen quotations. Prices and vendors are left out of API
responses for anyone without `price.view` / `vendor.view`. A PO is frozen in the database from
approval on, and its PDF is rendered from that frozen record (template version stored on the PO).

## 2. Go-live checklist (pilot day 0)

- [ ] SRS §8 defaults confirmed or changed (03-decisions items marked client-confirm)
- [ ] Departments loaded
- [ ] Users loaded (Excel), roles and permissions set, invites sent
- [ ] Vendor list loaded, **vendor emails checked by Procurement**
- [ ] Categories, default useful life, default warranty and QC checklists set
- [ ] Existing items imported, with current holders (`GO_LIVE_IMPORT`). Spot-check 20 against physical items
- [ ] Tag labels printed for existing items
- [ ] Letterhead/logo on the letter and PO checked by Rising
- [ ] `MAIL_MODE=live`. SMTP sender domain set up so mail isn't marked as spam (SPF/DKIM)
- [ ] Backups running (PITR on). One restore rehearsed
- [ ] Vercel: Pro plan, both projects in `sin1`, custom domain + HTTPS, production env vars set,
      cron jobs visible in the dashboard, `CRON_SECRET` set, preview deployments pointing at the
      staging database
- [ ] A 6–10 MB phone photo uploaded end to end (checks the direct-upload path)
- [ ] Requisitions already on paper are listed, and staff are told they finish on paper (D-29)
- [ ] Every stage has at least one active person with its permission (Settings health check)
- [ ] Training done (§3)
- [ ] Support channel and contact person agreed (§4)

## 3. Training (one day, by role group)

| Session | Who | Content |
|---|---|---|
| 30 min | All employees | Write a requisition, follow it, receive and acknowledge an item |
| 45 min | Dept/HR reviewers, IT Manager, Management | Queues, approve/reject, tracking board, reports |
| 60 min | Procurement, Store, QC | Vendors, quotes, PO, receiving with phone scan, QC |
| 45 min | IT Officer, Sys Admin | Handover/return/reassign, users, permissions, settings, leavers |

There's also a one-page quick guide per role, in PDF, linked from the app's help menu.

## 4. Running the pilot (4 weeks)

| Week | Focus |
|---|---|
| 1 | Confirm the defaults. Close the §8 questions. Daily 15-min check-in with the IT Manager. Fix blockers the same day |
| 2 | First full purchase cycle end to end (quote → PO → receive → QC → handover). Review OCR accuracy |
| 3 | Leaver and reassignment cases. The first warranty reminders fire. Management reviews the reports |
| 4 | Feedback round per role. Change list for the full version. Go / no-go meeting |

Support rules:
- A bug that blocks the flow is fixed or worked around within one working day.
- Settings changes are made by the Sys Admin, or by Bytespate on request.
- Hotfixes are deployed outside working hours, with no data migrations that drop anything.
- Nothing is ever deleted (D-18). A wrong entry is corrected with a recorded correction.

## 5. How we judge the pilot

| Measure | Target |
|---|---|
| Requisitions that went through the app (not on paper) | ≥ 90% |
| Requisitions where Management can see the current holder and days waiting | 100% |
| Items handed over without passing QC or without a tag | 0 |
| An employee seeing a price or vendor | 0 |
| Invoice fields correct without manual edits (Tesseract.js scan) | ≥ 60% of fields (invoice no., date, total, serials), measured from `OcrResult` vs the saved GRN |
| Wrong or duplicate POs emailed to vendors | 0 |
| Uptime during working hours | ≥ 99% |
| Users who rate it "easy" in the feedback round | ≥ 70% |

After the pilot, the data stays. If Rising goes ahead, the pilot database *is* production. Nothing
is re-entered.

## 6. Open: needs a decision from Bytespate or the client before P0

1. **Pilot start date** and so the build deadline (the estimate in §1 is ≈ 5–6 weeks).
2. ~~Hosting~~ **Decided: Vercel for both client and server** (D-30). Still open:
   - the domain (e.g. `assets.risinggroup…`, or a Bytespate subdomain)
   - whether the cost of Vercel Pro plus the Postgres PITR add-on goes to Rising or Bytespate
3. **Email sender**: which mailbox or domain sends (Rising's own domain is best, so vendors trust it).
4. ~~Cloud OCR consent~~ **Decided: Tesseract.js in the browser** (D-11). Still needed: the 10–20 sample invoices, to tune `parseInvoiceText`.
5. **Client contact** for daily check-ins, and who signs off the defaults.
6. **Pilot size**: all Rising staff, or one or two departments? This changes the training effort
   and how much data gets imported.
