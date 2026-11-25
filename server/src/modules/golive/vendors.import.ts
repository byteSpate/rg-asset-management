import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { nextNumber } from "../../core/ids"
import { cellText } from "../../core/import/import.cells"
import { runCommit, runPreview, type ImportSpec } from "../../core/import/import.run"
import type { ColumnSpec, ImportPreview, ParsedRow, RowIssue } from "../../core/import/import.types"

export const VENDOR_IMPORT_COLUMNS: ColumnSpec[] = [
  { header: "Name", required: true, example: "Star Tech & Engineering", maxLength: 120 },
  { header: "Email", required: true, type: "email", description: "Purchase orders are emailed here.", example: "sales@startech.com.bd" },
  { header: "Contact person", required: false, example: "Rafiq Ahmed", maxLength: 120 },
  { header: "Phone", required: false, example: "09678002003", maxLength: 30 },
  { header: "Address", required: false, example: "Multiplan Center, Elephant Road, Dhaka", maxLength: 300 },
  { header: "Trade licence no.", required: false, example: "TRAD/DNCC/012345/2024", maxLength: 60 },
  { header: "BIN/VAT no.", required: false, example: "000123456-0101", maxLength: 60 },
]

export function vendorImportSamples(): Record<string, string>[] {
  return [
    { Name: "Star Tech & Engineering", Email: "sales@startech.com.bd", "Contact person": "Rafiq Ahmed", Phone: "09678002003", Address: "Multiplan Center, Elephant Road, Dhaka", "Trade licence no.": "TRAD/DNCC/012345/2024", "BIN/VAT no.": "000123456-0101" },
    { Name: "Ryans Computers", Email: "b2b@ryans.com", "Contact person": "", Phone: "", Address: "", "Trade licence no.": "", "BIN/VAT no.": "" },
  ]
}

export interface VendorImportRow {
  rowNumber: number
  name: string
  email: string
  contactPerson: string | null
  phone: string | null
  address: string | null
  tradeLicenseNo: string | null
  binVat: string | null
}

const orNull = (s: string) => s || null

const spec: ImportSpec<VendorImportRow> = {
  columns: VENDOR_IMPORT_COLUMNS,
  validateRow(row: ParsedRow) {
    const v = row.values
    const name = cellText(v, "Name")
    const email = cellText(v, "Email").toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, issues: [{ rowNumber: row.rowNumber, column: "Email", message: "Enter a valid email address" }] }
    return {
      ok: true,
      value: {
        rowNumber: row.rowNumber, name, email, contactPerson: orNull(cellText(v, "Contact person")), phone: orNull(cellText(v, "Phone")),
        address: orNull(cellText(v, "Address")), tradeLicenseNo: orNull(cellText(v, "Trade licence no.")), binVat: orNull(cellText(v, "BIN/VAT no.")),
      },
    }
  },
  async validateAll(rows) {
    const issues: RowIssue[] = []
    const seen = new Map<string, number[]>()
    for (const r of rows) seen.set(r.name.toLowerCase(), [...(seen.get(r.name.toLowerCase()) ?? []), r.rowNumber])
    for (const [, at] of seen) if (at.length > 1) for (const n of at) issues.push({ rowNumber: n, column: "Name", message: `Same vendor as row${at.length > 2 ? "s" : ""} ${at.filter((x) => x !== n).join(", ")}` })
    const existing = await prisma.vendor.findMany({ select: { name: true } })
    const taken = new Set(existing.map((e) => e.name.toLowerCase()))
    for (const r of rows) if (taken.has(r.name.toLowerCase())) issues.push({ rowNumber: r.rowNumber, column: "Name", message: "This vendor is already on the list" })
    return issues
  },
  summarise: (rows) => ({ vendors: rows.length }),
}

export function previewVendorImport(buffer: Buffer, fileName: string): Promise<ImportPreview<VendorImportRow>> {
  return runPreview(buffer, fileName, spec)
}

export function commitVendorImport(buffer: Buffer, fileName: string, actorId: string): Promise<{ created: number }> {
  return runCommit(buffer, fileName, spec, (rows) =>
    prisma.$transaction(async (tx) => {
      for (const r of rows) {
        const code = await nextNumber(tx, "VEN")
        const { rowNumber: _n, ...data } = r
        const v = await tx.vendor.create({ data: { ...data, code, createdBy: actorId } })
        await writeAudit(tx, { entity: "VENDOR", entityId: v.id, action: "IMPORT", changedBy: actorId, after: { code, name: r.name } })
      }
      return { created: rows.length }
    }, { timeout: 60_000 })
  )
}
