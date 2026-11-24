# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Rising Group staff in ten roles, most of them non-technical: employees who ask for items, department
reviewers, the IT Manager and IT Officer, Procurement, the Store Officer, QC, Finance, Management
and the System Admin. Everyone works in one shared app that shows each person only what their role
and permissions allow.

Use is split between office desks and phones on the floor. The Store Officer and QC photograph
invoices, check deliveries and hand items over from a phone in the store or warehouse, often with
glare and one hand free.

## Product Purpose

Rising Group's asset management system, built from SRS v1.3. It tracks IT items (laptops,
printers, monitors) and non-IT items (such as furniture) through one chain: requisition, IT
decision, quotations, purchase order, delivery (GRN), quality check, Asset Tag, handover, custody
history and warranty.

It runs as a real one-month pilot on Rising's own requisitions, vendors and items. At the end of
the month Rising decides whether to go ahead. Success means no one goes back to paper, and nothing
gets stuck without someone being able to see where it is.

## Positioning

Every step has exactly one owner, and the app can show who holds each requisition and for how many
days. No item reaches an employee without passing QC and getting an Asset Tag. History is never
deleted. Employees never see prices or vendor names; the server enforces this, not just the
screens.

## Operating Context

- "Waiting for me" is each person's home: everything they must act on, oldest first.
- Requisition letters, purchase orders and GRNs are printed or sent as PDFs on letterhead.
- Staff are loaded on day one from a one-time Excel import, then added one by one.
- Warranty reminders go out 30 and 7 days before expiry.
- All amounts are in BDT.

## Capabilities and Constraints

- Every SRS §7 feature works end to end. Every SRS §6 rule is enforced by the server.
- Repairs, payroll deductions, depreciation values, a vendor portal and native apps are out of
  scope for the pilot.
- Hosted on Vercel, with no event or queue infrastructure. Emails are sent synchronously.
- Detailed product design lives in `docs/01-product-design.md` to `docs/05-pilot-plan.md`.

## Brand Commitments

- Name: "Rising Group Assets".
- Rising Group has official brand colours, a logo and possibly fonts. The user will share them,
  and the app's palette and identity must follow them. **Pending: not yet received.** Do not invent
  Rising's colours or logo.
- The red `#FE0101` and green `#028805` on the current sign-in panel came from HRMS, not from
  Rising. They are not Rising's brand.

## Evidence on Hand

- SRS v1.3 (the client's requirements document).
- No logo, letterhead or brand guide yet. Until Rising sends them, the wordmark is plain text.
- No testimonials, metrics or customer claims; none may be invented.

## Product Principles

1. Clear before clever. Ten roles of mostly non-technical staff must learn it in a day, so each
   screen says what is waiting and what to do next.
2. Nothing hides. Who holds what, and for how long, is always visible.
3. Trust is the product. Data and history are real, permanent and correct.
4. It must work on the floor as well as at the desk: phone-sized, glare-tolerant, one-handed.
5. It must carry Rising Group's identity. It should feel neither generic and grey, nor playful,
   nor like a cold, bank-style form.

## Accessibility & Inclusion

- WCAG 2.2 AA.
- Text must stay readable for non-technical users: no small, light or decorative type in working
  screens.
- Touch targets of at least 44 px on phones.
- Contrast that holds up under warehouse glare.
