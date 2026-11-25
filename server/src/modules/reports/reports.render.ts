import ExcelJS from "exceljs"

import { dhakaDateKey } from "../../core/clock"
import { escapeHtml as e, renderLetterhead } from "../../core/pdf"
import type { Cell, Column, ReportTable } from "./reports.service"

export interface RenderMeta {
  generatedAt: Date
  generatedBy: string
}

const bdt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const stamp = (m: RenderMeta) => `Generated ${dhakaDateKey(m.generatedAt)} by ${m.generatedBy}`

/** One sheet: title (row 1), filters (row 2), headers (row 4), data; money stays numeric so Excel can total it. */
export async function reportXlsx(t: ReportTable, meta: RenderMeta): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = "Rising Group Assets"
  const ws = wb.addWorksheet(t.title.slice(0, 31))
  ws.getCell("A1").value = t.title
  ws.getCell("A1").font = { bold: true, size: 14 }
  ws.getCell("A2").value = `${t.subtitle} · ${stamp(meta)}`
  const header = ws.getRow(4)
  t.columns.forEach((c, i) => { header.getCell(i + 1).value = c.label })
  header.font = { bold: true }
  const put = (rowNo: number, values: Record<string, Cell>) => {
    const row = ws.getRow(rowNo)
    t.columns.forEach((c, i) => {
      const v = values[c.key]
      const cell = row.getCell(i + 1)
      cell.value = v ?? null
      if (c.kind === "money") cell.numFmt = "#,##0.00"
    })
    return row
  }
  t.rows.forEach((r, n) => put(5 + n, r))
  if (t.totals) {
    const row = put(5 + t.rows.length, t.totals)
    row.getCell(1).value = "Total"
    row.font = { bold: true }
  }
  t.columns.forEach((c, i) => {
    const longest = Math.max(c.label.length, ...t.rows.map((r) => String(r[c.key] ?? "").length))
    ws.getColumn(i + 1).width = Math.min(50, Math.max(10, longest + 2))
  })
  ws.views = [{ state: "frozen", ySplit: 4 }]
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function cellHtml(c: Column, v: Cell): string {
  if (v == null || v === "") return "—"
  if (c.kind === "money") return e(bdt.format(Number(v)))
  return e(String(v))
}

/** A4 landscape table on the letterhead. */
export function reportHtml(t: ReportTable, meta: RenderMeta): string {
  const num = (c: Column) => c.kind === "money" || c.kind === "int"
  const head = t.columns.map((c) => `<th${num(c) ? ' class="n"' : ""}>${e(c.label)}</th>`).join("")
  const body = t.rows.length === 0
    ? `<tr><td colspan="${t.columns.length}" class="empty">Nothing to show for these filters.</td></tr>`
    : t.rows.map((r) => `<tr>${t.columns.map((c) => `<td${num(c) ? ' class="n"' : ""}>${cellHtml(c, r[c.key] ?? null)}</td>`).join("")}</tr>`).join("")
  const totals = t.totals ? `<tr class="t">${t.columns.map((c, i) => `<td${num(c) ? ' class="n"' : ""}>${i === 0 ? "Total" : t.totals![c.key] != null ? cellHtml(c, t.totals![c.key]!) : ""}</td>`).join("")}</tr>` : ""
  return renderLetterhead(t.title, `<style>
  @page{size:A4 landscape;margin:14mm}
  .sub{font-size:9pt;color:#5b6475;margin:-6px 0 10px}
  table{width:100%;border-collapse:collapse;font-size:8.5pt}
  th,td{border-bottom:1px solid #d5d9e0;padding:4px 6px;text-align:left;vertical-align:top}
  th{background:#f1f3f6}.n{text-align:right;font-variant-numeric:tabular-nums}
  tr.t td{font-weight:700;border-top:2px solid #1d2433}.empty{text-align:center;color:#5b6475;padding:16px}
  </style><p class="sub">${e(t.subtitle)} · BDT · ${e(stamp(meta))}</p><table><thead><tr>${head}</tr></thead><tbody>${body}${totals}</tbody></table>`)
}
