import { DHAKA_TZ } from "../../core/clock"
import { escapeHtml as e } from "../../core/pdf"

const bdt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const longDate = new Intl.DateTimeFormat("en-GB", { timeZone: DHAKA_TZ, day: "numeric", month: "short", year: "numeric" })

/** BDT only (D-12), Bangladeshi digit grouping: ৳ 1,25,000.00 */
export function formatBdt(amount: string | number): string {
  return `৳ ${bdt.format(Number(amount))}`
}

export interface PoForPdf {
  poNo: string
  createdAt: string
  approvedAt: string | null
  approvedByName: string | null
  requisitionRef: string | null
  vendor: { name: string; code: string; email: string; address: string | null; contactPerson: string | null }
  lines: { description: string; quantity: number; unitPrice: string; lineTotal: string }[]
  subtotal: string
  otherCharges: string
  total: string
  deliveryAddress: string
  terms: string | null
}

/** PO template version 1. A frozen PO always prints with the version stored on it. */
export function renderPoHtml(po: PoForPdf): string {
  const rows = po.lines
    .map((l) => `<tr><td>${e(l.description)}</td><td class="n">${l.quantity}</td><td class="n">${formatBdt(l.unitPrice)}</td><td class="n">${formatBdt(l.lineTotal)}</td></tr>`)
    .join("")
  return `
<style>
  .meta{display:flex;justify-content:space-between;gap:24px;margin-bottom:16px}
  .box{border:1px solid #d5d9e0;padding:10px 12px;flex:1}
  .lbl{font-size:9pt;color:#5b6475;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px}
  table.l{border-collapse:collapse;width:100%;margin:14px 0}table.l th,table.l td{border:1px solid #d5d9e0;padding:6px 8px;text-align:left}
  .n{text-align:right;white-space:nowrap}.tot td{font-weight:700}
</style>
<div class="meta">
  <div>PO No: <strong>${e(po.poNo)}</strong><br>Date: ${longDate.format(new Date(po.createdAt))}${po.requisitionRef ? `<br>Requisition: ${e(po.requisitionRef)}` : ""}</div>
</div>
<div class="meta">
  <div class="box"><div class="lbl">Vendor</div>${e(po.vendor.name)} (${e(po.vendor.code)})${po.vendor.contactPerson ? `<br>Attn: ${e(po.vendor.contactPerson)}` : ""}${po.vendor.address ? `<br>${e(po.vendor.address)}` : ""}<br>${e(po.vendor.email)}</div>
  <div class="box"><div class="lbl">Deliver to</div>${e(po.deliveryAddress)}</div>
</div>
<p>Please supply the following items, as per your quotation.</p>
<table class="l">
  <tr><th>Item</th><th class="n">Qty</th><th class="n">Unit price</th><th class="n">Amount</th></tr>
  ${rows}
  <tr><td colspan="3" class="n">Subtotal</td><td class="n">${formatBdt(po.subtotal)}</td></tr>
  <tr><td colspan="3" class="n">Other charges</td><td class="n">${formatBdt(po.otherCharges)}</td></tr>
  <tr class="tot"><td colspan="3" class="n">Total (BDT)</td><td class="n">${formatBdt(po.total)}</td></tr>
</table>
${po.terms ? `<div class="lbl">Terms</div><p>${e(po.terms)}</p>` : ""}
<p>${po.approvedByName ? `Approved by ${e(po.approvedByName)}${po.approvedAt ? ` on ${longDate.format(new Date(po.approvedAt))}` : ""}` : "Draft: not approved yet"}</p>`
}
