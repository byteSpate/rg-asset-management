# 01 — Product design: Rising Group Asset Management (pilot)

Status: draft for approval · 2026-11-22 · Source of truth: SRS v1.3 (9 Nov 2026)

| Doc | What it covers |
|---|---|
| [00-srs-vs-hrms-drift.md](00-srs-vs-hrms-drift.md) | Where the SRS and the HRMS asset module agree and differ |
| **01-product-design.md** | What we build, for whom, why. Roles, flow, screens, rules |
| [02-architecture.md](02-architecture.md) | Stack, modules, data model, workflow engine, permissions, integrations |
| [03-decisions.md](03-decisions.md) | Every decision with its reason, including the defaults for SRS §8 |
| [04-hrms-reuse-map.md](04-hrms-reuse-map.md) | Which HRMS files we copy, adapt, or leave behind |
| [05-pilot-plan.md](05-pilot-plan.md) | Build phases, go-live, the 1-month pilot, support, success criteria |

---

## 1. Intent

Rising Group's staff will use this app **for real, for one month**, for IT items (laptops,
printers, monitors) and non-IT items (e.g. furniture): every feature in SRS v1.3, run
on their own requisitions, vendors and items. It is a pilot, not a click-through demo. At the end
of the month they decide whether to go ahead. So:

- It must be **complete against the SRS**. A missing step breaks the chain (no QC means no Asset Tag,
  and no tag means no handover).
- It must be **trustworthy**. Data entered in the pilot is real and must survive into the full system.
- It must be **easy**. Ten kinds of users, most of them non-technical, will learn it in a day.

The SRS is the priority. The HRMS asset module (HR-MNG-V1) supplies proven code for the parts that
overlap: custody history, tags, handover/return, price hiding, audit, export, mail, files, import
and login. It never decides product behaviour.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Every SRS §7 feature works end to end: requisition letters through to item history and warranty.
2. Every SRS §6 rule is enforced by the server, not just hidden in the UI.
3. Management can see, at any moment, who holds every requisition and for how many days.
4. Existing items and staff are loaded on day one, so the register is complete from the start.
5. The SRS §8 open points ship with sensible defaults. Reminder days, recipients, thresholds,
   approvers and formats are Settings, so an admin can change them with no redeploy. The
   requisition form fields and the letter layout are code: changing them is a small release
   (D-08).

**Non-goals (this pilot)**
- Payroll deductions, recoveries, accounting journals, depreciation value (HRMS has them; SRS does not).
- A vendor portal. Vendors never log in (SRS §6.4).
- Native mobile apps. The web app is responsive, so the Store Officer can photograph invoices from a phone.
- Multi-company / SaaS tenancy.
- Stationery and other supplies that aren't tracked one by one. (Non-IT items such as furniture
  **are in scope**. They use the same flow, with category-specific QC checks, D-25.)
- Repairs (D-25).

**Anti-goals: what would make the pilot fail even if the code "works"**
- An employee sees a vendor name or a price (SRS §6.5).
- An item reaches an employee without passing QC or without a tag.
- History is lost or edited. Nothing in the custody or requisition trail can be deleted.
- A requisition stalls and nobody can see where it is stuck.
- A wrong email reaches a real vendor (a PO sent twice, or to the wrong vendor).
- Staff go back to paper because a screen is confusing.

## 3. Users and roles

Ten roles, from SRS §2. A user has **one primary role** plus optional extra permissions granted by
the System Administrator ("sets what each person can see", SRS §2). See 02-architecture §5.

| Role | Main screens | Can see prices? (default) |
|---|---|---|
| Employee | New requisition · My requisitions · My items | Never |
| HR / Department user | Department queue (check requisitions from their department) | No |
| IT Manager | Decision queue · Quotation approval · PO approval · Vendors · Useful life · Categories | Yes |
| IT Officer | Handover queue · Returns · Reassign · Item search | No |
| Procurement Officer | Quotations · Purchase Orders · Vendors (read) | Yes |
| Store / Inventory Officer | Receiving (with invoice scan) · Store list · Tag labels | Yes (needs it to check the invoice) |
| QC/QA Officer | QC queue (pass / fail per unit) | No |
| Finance / Authorized user | Purchase and cost reports | Only if granted |
| Management | Tracking board · Reports · Item history (everything, read-only) | Yes |
| System Administrator | Users · Departments · Permissions · Settings · Import | Yes |

A person can hold more than one job (e.g. the IT Manager also approves for the IT department).
That is handled with extra permissions and department membership, not a second login.

## 4. The requisition flow

The SRS §3 steps, made concrete. Each box is a **stage**. At every stage the system records who
holds the requisition and since when (SRS §4).

```
 Employee           Dept/HR            IT Manager                     IT Officer
 ┌──────────┐      ┌──────────┐      ┌────────────┐   in store?   ┌───────────────┐
 │1 Write   │─────►│2 Dept    │─────►│3 IT        │──── yes ─────►│8 Handover     │──► CLOSED
 │  letter  │      │  check   │      │  decision  │               └───────────────┘
 └──────────┘      └────┬─────┘      └─────┬──────┘                      ▲
                        │reject+reason     │reject+reason                │
                        ▼                  ▼                             │
                    REJECTED           REJECTED                          │
                                           │ no (needs buying)           │
                                           ▼                             │
   Procurement           IT Manager          Procurement   Store        QC/QA
 ┌─────────────┐      ┌─────────────┐    ┌────────────┐ ┌──────────┐ ┌──────────┐  pass: tag,
 │4a Get quotes│─────►│4b Approve   │───►│5 PO make → │►│6 Receive │►│7 QC      │──warranty,──┘
 │  (vendor    │      │  best offer │    │  approve → │ │ + invoice│ │ per unit │  into store
 │   list only)│      └─────────────┘    │  email     │ │   scan   │ └────┬─────┘
 └─────────────┘                         └────────────┘ └──────────┘      │fail
                                                              ▲           ▼
                                                              └── back to vendor (replacement)
```

Rules for the flow:
- **Step 1.** The employee fills a fixed form (see 03-decisions D-08 for the fields). Submitting creates
  the letter, with reference `REQ-2026-0001`. The letter is visible online, downloadable as PDF,
  and printable. A draft can be saved first.
- **Step 2.** It goes to the HR/Department users of the requester's department. Any one of them decides.
  Approve moves it on. Reject needs a reason, and the employee sees the reason.
- **Step 3.** The IT Manager approves or rejects (reason required). On approval the IT Manager answers
  "fulfil from store?":
  - If enough matching items are IN_STORE for the **whole quantity**, the IT Manager reserves
    specific units and the requisition jumps to step 8 (SRS: skip 4–7).
  - Otherwise the whole quantity is bought, and it goes to Procurement. It is all or nothing in the
    pilot (D-07).
- **Step 4a.** Procurement records one or more quotations, from vendors on the approved list only. Each
  quotation has a price, delivery time, warranty and an optional scanned quote.
- **Step 4b.** Procurement marks the best one. The IT Manager approves the choice, or sends it back with a note.
- **Step 5.** Procurement makes the PO. The system pre-fills it from the approved quotation, with
  reference `PO-2026-0001` and a PDF on the letterhead. Procurement checks the delivery address and
  terms, then submits it. The IT Manager approves it, or sends it back to Procurement with a note. On approval it is emailed to the vendor with the
  PDF attached, and Procurement is copied. Sending is one-shot and recorded. Resending is an
  explicit action and is also recorded.
- **Step 6.** The Store Officer opens the PO, records the delivery, and photographs the invoice (or PO
  copy). The system reads vendor, invoice no., date, line items, serials and amounts, and fills the
  form. The officer checks, corrects and saves. Partial deliveries are allowed. Each unit starts
  in "awaiting QC", and QC can inspect it straight away without waiting for the rest.
- **Step 7.** For each unit, the QC/QA Officer fills a short checklist (powers on, no physical damage,
  matches the PO spec, serial recorded), adds photos if needed, and passes or fails it.
  - **Pass:** the item gets its Asset Tag `RG-AST-00001`. Warranty starts at the receive date for the
    quoted months. Useful life comes from the category default and goes to the IT Manager to confirm
    or change. The unit is reserved for this requisition.
  - **Fail:** the unit is marked "returned to vendor" with the reason. The PO stays open for a
    replacement delivery.
- **Step 8.** The IT Officer hands the reserved unit to the employee, recording its condition and
  optional photos. The employee confirms receipt in-app. The requisition closes.

Cancel:
- The employee may withdraw their own requisition **before** the IT Manager decides (from draft,
  department check or IT decision).
- After that, only the IT Manager can cancel, with a reason (e.g. the vendor can't supply).
- Requisitions that are already on paper at go-live finish on paper. They aren't imported (D-29).

**Corrections** (D-28). Nothing is deleted or rewritten, but mistakes happen:
- **Mistyped details** (serial, model, invoice no./amounts, location, warranty): the owning role
  edits them with a required reason. The old and new values are kept in the item's history.
- **Wrong handover**: the IT Officer uses "Correct handover". This closes the wrong assignment
  with reason CORRECTION and opens the right one. Both stay visible, marked as a correction.
- **QC passed by mistake**: the IT Manager sends the item for re-check. That records a new QC
  inspection. If the re-check fails, the item is retired with reason "Failed QC re-check".
- **Approval given by mistake**: the IT Manager cancels the requisition with a reason, and the
  employee writes a new one.

## 5. What each person sees (SRS §4)

| Who | Sees |
|---|---|
| Management | Everything: every stage, current holder, days with them, full history. Read-only. |
| Employee | Their own requisition with full detail **until the IT Manager decides**. After that, only: "Approved — your requisition is being processed" (or "Rejected — reason"). Then the item, once it's handed over. Never vendors, quotes, POs or prices. |
| Other staff | Only requisitions at, or past, stages that are part of their job. E.g. QC sees received units, not quotations. |

This is enforced in the API response, by leaving fields out rather than hiding them on screen. That is the
HRMS `asset.access.ts` pattern.

## 6. After handover: item life (SRS §5)

Each item has **one history page**: tag, details, status, current holder, a warranty bar, a
useful-life bar, and a timeline of every event (received, QC, each holder with dates, returns,
reassignments, retirement). The page is printable. History is never deleted. Holders are shown by
name and ID Code even after they leave.

- **Status** (derived, never typed in): `IN_STORE` · `RESERVED` · `IN_USE` · `RETIRED`.
  "In store" means "not given to anyone" (SRS §5). A unit that fails QC never becomes an item.
  It shows as "returned to vendor" on the delivery record.
- **Warranty**: months and end date, time left, and reminder emails before it ends (default: 30 days and
  7 days before, to the IT Manager and IT Officer; can be changed in Settings).
- **Useful life**: set by the IT Manager per item, with the category as default. Shows time left only
  (no money value; see 03-decisions D-10).
- **Return / reassign**: the IT Officer takes an item back (condition in) and it returns to the store.
  The IT Officer then gives it to someone else. Both names stay in the history.
- **Employee leaves**: when the System Administrator deactivates a user, their items automatically show as
  "In store — needs check", and the IT Officer gets a task to physically collect and inspect them.
  The history notes "returned on leaving".
  - The leaver's open requisitions are cancelled with the note "requester left". Units reserved for
    them go back to the store.
  - The system won't deactivate the only person who can act at a stage: the only IT Manager, the
    only department reviewer with no HR fallback, and so on. It first asks the admin to give that
    permission to someone else.
- **Retire**: the IT Manager retires an item with a reason. Irreversible.

## 7. Screens (by role)

```
┌ Rising Group Assets ─────────────────────────────── [🔔 3]  Karim (IT Manager) ▾ ┐
│ Dashboard │ Requisitions │ Quotations │ POs │ Store │ Items │ Vendors │ Reports │
├──────────────────────────────────────────────────────────────────────────────────┤
│ Waiting for me (4)                                                               │
│  REQ-2026-0012  Laptop ×1   Sales      Decision        2 days                    │
│  REQ-2026-0009  Monitor ×2  Finance    Approve quote   1 day                     │
│  PO-2026-0004   Star Tech   (PO)       Approve PO      today                     │
│ Warranty ending in 30 days (2)   ·   Useful life to confirm (3)                  │
└──────────────────────────────────────────────────────────────────────────────────┘
```

Every role lands on **"Waiting for me"**: the list of things it must act on, oldest first, with
days waiting. Navigation shows only the sections the person's permissions allow.

Management's **Tracking board**:
```
 Requisition     Item         Stage            With              Days  Total days
 REQ-2026-0012   Laptop ×1    IT decision      IT Manager         2      4
 REQ-2026-0007   Printer ×1   Receiving        Store Officer      6 ⚠    19
```
(Days are counted as calendar days. ⚠ marks anything over the threshold in Settings, default 3 days.)

Other key screens: the requisition form and letter view; the quotation comparison table (side by
side, cheapest highlighted); PO preview; receiving with camera capture and the scanned fields
next to the photo; the QC checklist; handover; item history; vendor list; reports; users and
permissions; settings.

## 8. Reports (PDF and Excel)

1. Asset register (filters: category, status, department, holder)
2. Who has what (by person or department)
3. Requisition tracking and ageing (days per stage and per holder)
4. Warranty expiring (next 30/60/90 days)
5. Useful life ending
6. Purchases by vendor (price-restricted)
7. Item history (one item, printable)
8. QC results (pass/fail by vendor)

## 9. Email and in-app alerts

Each event below sends an in-app notification plus an email to the people who must act, or to the
requester:

- requisition waiting for department check
- requisition waiting for the IT decision
- approved or rejected (to the employee, with the reason)
- quotation needs approval
- PO needs approval
- **PO emailed to the vendor**
- delivery received, so QC is waiting
- QC passed or failed
- ready for handover
- item handed over (to the employee, with an acknowledge link)
- warranty reminder
- useful life ending
- a requisition stuck past the threshold (daily digest to Management)

## 10. Rules (SRS §6) and where they're enforced

| # | Rule | Enforcement |
|---|---|---|
| 1 | Every requisition starts as a letter from the form | The only create path is the form. The letter is generated on submit. |
| 2 | Rejection shows its reason | API rejects an empty reason. The employee view shows it. |
| 3 | Vendors only from the list; only IT Manager + approved managers change it | Quotations and POs reference `Vendor` by id (no free text). Edits need the `vendor.manage` permission. |
| 4 | Vendors never log in | No vendor accounts exist in the data model |
| 5 | Only allowed staff see prices | Response serializer drops price fields unless the user has `price.view`. Employees can never be granted it. |
| 6 | Nothing enters the store without QC | Asset records are created only by a QC pass (or the one-time go-live import, flagged as such) |
| 7 | No handover without an Asset Tag | Handover takes an asset id. Every asset has a tag from the moment it is created. |
| 8 | Unique Asset Tag per item, unique ID Code per user | DB unique constraints |
| 9 | Every step records who and when | Every write goes through a service that writes an audit row and a stage-history row in the same transaction |
| 10 | Item history never deleted | No delete endpoints for assets, assignments, requisitions or history. History tables are append-only. |

## 11. Open points for the client (carried into the pilot as defaults)

Confirm in week 1 of the pilot.
- **Settings** (no deploy): the warranty reminder days and recipients, who approves the chosen
  quotation and the PO, the tag/ID formats, and the stuck threshold.
- **Small release**: the requisition form fields and the letter look.
- **Small release, only if they want a money value**: the useful-life display.

See 03-decisions.
