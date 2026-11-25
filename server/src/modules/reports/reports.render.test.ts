import ExcelJS from "exceljs"
import { describe, expect, it } from "vitest"

import { reportHtml, reportXlsx } from "./reports.render"
import type { ReportTable } from "./reports.service"

const table: ReportTable = {
  key: "purchases", title: "Purchases by vendor", subtitle: "POs sent 2026-09-01 to 2026-11-30",
  columns: [{ key: "vendor", label: "Vendor", kind: "text" }, { key: "orders", label: "Purchase orders", kind: "int" }, { key: "total", label: "Total (BDT)", kind: "money" }],
  rows: [{ vendor: "<Star> & Co", orders: 2, total: 125000.5 }],
  totals: { orders: 2, total: 125000.5 },
}
const meta = { generatedAt: new Date("2026-11-25T06:00:00Z"), generatedBy: "Tanvir Rahman" }

describe("report renderers", () => {
  it("XLSX: title, filters, headers on row 4; money is a number with a #,##0.00 format", async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load((await reportXlsx(table, meta)) as never)
    const ws = wb.worksheets[0]!
    expect(ws.getCell("A1").value).toBe("Purchases by vendor")
    expect(String(ws.getCell("A2").value)).toContain("2026-09-01")
    expect(ws.getRow(4).values).toEqual([undefined, "Vendor", "Purchase orders", "Total (BDT)"])
    const money = ws.getCell("C5")
    expect(money.value).toBe(125000.5)
    expect(money.numFmt).toBe("#,##0.00")
    expect(ws.getCell("A6").value).toBe("Total")
  })

  it("PDF HTML escapes text, formats taka and says who generated it", () => {
    const html = reportHtml(table, meta)
    expect(html).toContain("&lt;Star&gt; &amp; Co")
    expect(html).toContain("1,25,000.50")
    expect(html).toContain("Tanvir Rahman")
    expect(html).not.toContain("<Star>")
  })
})
