import { DHAKA_TZ } from "../../core/clock"
import { escapeHtml as e } from "../../core/pdf"
import type { LetterSource } from "./requisition.serialize"

const longDate = new Intl.DateTimeFormat("en-GB", { timeZone: DHAKA_TZ, day: "numeric", month: "short", year: "numeric" })
const fmt = (iso: string | null) => (iso ? longDate.format(new Date(iso.length === 10 ? `${iso}T00:00:00+06:00` : iso)) : "—")

/** Letter template version 1 (D-08). A new layout gets a new version; old letters keep theirs. */
export function renderRequisitionLetter(v: LetterSource): string {
  const item = `${v.category.name} ×${v.quantity}`
  const decision = (d: string | null) => (d === "APPROVED" ? "Approved" : d === "REJECTED" ? "Rejected" : d === "CANCELLED" ? "Cancelled" : d ? d : "")
  const trail = (label: string, t: LetterSource["trail"][number] | undefined) =>
    t?.at
      ? `<tr><td>${label}</td><td>${e(t.by ?? "—")}</td><td>${e(decision(t.decision))}</td><td>${fmt(t.at)}</td></tr>`
      : `<tr><td>${label}</td><td>Pending</td><td></td><td></td></tr>`
  const dept = v.trail.find((t) => t.step === "DEPT_REVIEW")
  const it = v.trail.find((t) => t.step === "IT_DECISION")
  return `
<style>
  .meta{display:flex;justify-content:space-between;margin-bottom:16px}
  table.f{border-collapse:collapse;width:100%;margin:12px 0 18px}table.f td{border:1px solid #d5d9e0;padding:6px 8px;vertical-align:top}
  table.f td:first-child{width:32%;color:#5b6475}
  .sign{margin-top:28px}.trail th,.trail td{border:1px solid #d5d9e0;padding:5px 8px;text-align:left;font-size:10pt}
  .trail{border-collapse:collapse;width:100%;margin-top:22px}
</style>
<div class="meta"><div>Ref: <strong>${e(v.refNo ?? "")}</strong></div><div>Date: ${fmt(v.submittedAt)}</div></div>
<p>To: IT Manager<br>Rising Group</p>
<p><strong>Subject: Requisition for ${e(item)}</strong></p>
<p>Dear Sir/Madam,</p>
<p>I request the following for my work. The details are below.</p>
<table class="f">
  <tr><td>Item</td><td>${e(item)}</td></tr>
  <tr><td>Specification</td><td>${e(v.specification)}</td></tr>
  <tr><td>Purpose</td><td>${e(v.purpose)}</td></tr>
  <tr><td>Urgency</td><td>${v.urgency === "URGENT" ? "Urgent" : "Normal"}</td></tr>
  <tr><td>Needed by</td><td>${fmt(v.neededBy)}</td></tr>
  ${v.replacesAssetTag ? `<tr><td>Replaces item</td><td>${e(v.replacesAssetTag)}</td></tr>` : ""}
</table>
<p>Thank you.</p>
<div class="sign">
  <div>${e(v.requester.fullName)}</div>
  <div>${e(v.requester.designation ?? "")}</div>
  <div>ID Code: ${e(v.requester.idCode)}</div>
  <div>${e(v.department.name)}</div>
</div>
<table class="trail">
  <tr><th>Step</th><th>By</th><th>Decision</th><th>Date</th></tr>
  ${trail("Department check", dept)}
  ${trail("IT decision", it)}
</table>`
}
