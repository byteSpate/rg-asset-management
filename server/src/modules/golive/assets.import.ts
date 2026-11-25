import { randomUUID } from "node:crypto"

import prisma from "../../config/prisma"
import { cellText, isValidIsoDate } from "../../core/import/import.cells"
import { runCommit, runPreview, type ImportSpec } from "../../core/import/import.run"
import type { ColumnSpec, ImportPreview, ParsedRow, RowIssue } from "../../core/import/import.types"
import { getSetting } from "../../core/settings.service"
import { Prisma, type AssetCondition } from "../../generated/prisma/client"
import { addMonthsDhaka } from "../assets/asset.tag"

/** D-19: the one-time import of what Rising already owns, with who holds it now. */
export const ASSET_IMPORT_COLUMNS: ColumnSpec[] = [
  { header: "Category", required: true, description: "An existing category's code or name.", example: "Laptop" },
  { header: "Name", required: true, example: "HP EliteBook 840 G9", maxLength: 120 },
  { header: "Brand", required: false, example: "HP", maxLength: 80 },
  { header: "Model", required: false, example: "EliteBook 840 G9", maxLength: 120 },
  { header: "Serial", required: false, description: "Required for categories that track serials. Unique.", example: "5CG2341ABC", maxLength: 80 },
  { header: "Asset Tag", required: false, description: "The tag already on the item. Leave blank to issue the next one.", example: "", maxLength: 30 },
  { header: "Purchase date", required: false, type: "date", description: "YYYY-MM-DD", example: "2025-06-01" },
  { header: "Purchase cost", required: false, type: "decimal", description: "BDT, digits only.", example: "98000" },
  { header: "Vendor", required: false, description: "A vendor already on the list, by name.", example: "Star Tech & Engineering" },
  { header: "Warranty months", required: false, type: "integer", example: "18" },
  { header: "Useful life months", required: false, type: "integer", description: "Blank = the category default.", example: "36" },
  { header: "Location", required: false, example: "Head office, floor 3", maxLength: 120 },
  { header: "Holder ID Code", required: false, description: "Who has it now (an active person). Blank = in the store.", example: "RG-1042" },
  { header: "Condition", required: false, type: "choice", allowed: ["New", "Good", "Fair", "Damaged"], description: "Blank = Good.", example: "Good" },
]

export function assetImportSamples(): Record<string, string>[] {
  return [
    { Category: "Laptop", Name: "HP EliteBook 840 G9", Brand: "HP", Model: "EliteBook 840 G9", Serial: "5CG2341ABC", "Asset Tag": "", "Purchase date": "2025-06-01", "Purchase cost": "98000", Vendor: "Star Tech", "Warranty months": "18", "Useful life months": "36", Location: "Head office", "Holder ID Code": "RG-1042", Condition: "Good" },
    { Category: "Chair", Name: "Office chair", Brand: "", Model: "", Serial: "", "Asset Tag": "", "Purchase date": "", "Purchase cost": "", Vendor: "", "Warranty months": "", "Useful life months": "", Location: "Floor 3 store", "Holder ID Code": "", Condition: "" },
  ]
}

export interface AssetImportRow {
  rowNumber: number
  category: string
  categoryId: string | null
  name: string
  brand: string | null
  model: string | null
  serial: string | null
  tag: string | null
  purchaseDate: string | null
  cost: number | null
  vendor: string | null
  vendorId: string | null
  warrantyMonths: number | null
  usefulLifeMonths: number | null
  location: string | null
  holderCode: string | null
  holderId: string | null
  condition: AssetCondition
}

const orNull = (s: string) => s || null
const CONDITIONS: Record<string, AssetCondition> = { new: "NEW", good: "GOOD", fair: "FAIR", damaged: "DAMAGED" }
const key = (s: string) => s.trim().toUpperCase()

const spec: ImportSpec<AssetImportRow> = {
  columns: ASSET_IMPORT_COLUMNS,
  validateRow(row: ParsedRow) {
    const v = row.values
    const n = row.rowNumber
    const issues: RowIssue[] = []
    const date = cellText(v, "Purchase date")
    if (date && !isValidIsoDate(date)) issues.push({ rowNumber: n, column: "Purchase date", message: "Use a real date like 2025-06-01" })
    const costRaw = cellText(v, "Purchase cost").replace(/,/g, "")
    if (costRaw && !/^\d+(\.\d{1,2})?$/.test(costRaw)) issues.push({ rowNumber: n, column: "Purchase cost", message: "Digits only, at most 2 decimals" })
    const months = (h: string) => {
      const raw = cellText(v, h)
      if (!raw) return null
      if (!/^\d{1,3}$/.test(raw) || Number(raw) > 240) { issues.push({ rowNumber: n, column: h, message: "A whole number of months, up to 240" }); return null }
      return Number(raw)
    }
    const warrantyMonths = months("Warranty months")
    const usefulLifeMonths = months("Useful life months")
    const condRaw = cellText(v, "Condition").toLowerCase()
    if (condRaw && !CONDITIONS[condRaw]) issues.push({ rowNumber: n, column: "Condition", message: "Use New, Good, Fair or Damaged" })
    const tag = cellText(v, "Asset Tag")
    if (tag && !/^[A-Za-z0-9-]{3,30}$/.test(tag)) issues.push({ rowNumber: n, column: "Asset Tag", message: "Letters, digits and dashes only" })
    if (issues.length) return { ok: false, issues }
    return {
      ok: true,
      value: {
        rowNumber: n, category: cellText(v, "Category"), categoryId: null, name: cellText(v, "Name"), brand: orNull(cellText(v, "Brand")), model: orNull(cellText(v, "Model")),
        serial: orNull(cellText(v, "Serial")), tag: tag ? key(tag) : null, purchaseDate: orNull(date), cost: costRaw ? Number(costRaw) : null,
        vendor: orNull(cellText(v, "Vendor")), vendorId: null, warrantyMonths, usefulLifeMonths, location: orNull(cellText(v, "Location")),
        holderCode: orNull(cellText(v, "Holder ID Code")), holderId: null, condition: CONDITIONS[condRaw] ?? "GOOD",
      },
    }
  },
  /** Lookups and every uniqueness rule, in the file and against the database (case-insensitive). */
  async validateAll(rows) {
    const issues: RowIssue[] = []
    const add = (r: AssetImportRow, column: string, message: string) => issues.push({ rowNumber: r.rowNumber, column, message })
    const [cats, vendors] = await Promise.all([
      prisma.assetCategory.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true, requiresSerial: true, defaultUsefulLifeMonths: true } }),
      prisma.vendor.findMany({ select: { id: true, name: true } }),
    ])
    const cat = new Map<string, (typeof cats)[number]>()
    for (const c of cats) { cat.set(c.code.toLowerCase(), c); cat.set(c.name.toLowerCase(), c) }
    const vend = new Map(vendors.map((x) => [x.name.toLowerCase(), x.id]))
    const codes = [...new Set(rows.map((r) => r.holderCode).filter((c): c is string => !!c).map(key))]
    const people = await prisma.user.findMany({ where: { idCode: { in: codes, mode: "insensitive" } }, select: { id: true, idCode: true, isActive: true } })
    const person = new Map(people.map((p) => [key(p.idCode), p]))

    for (const [field, column] of [["serial", "Serial"], ["tag", "Asset Tag"]] as const) {
      const seen = new Map<string, number[]>()
      for (const r of rows) { const val = r[field]; if (val) seen.set(key(val), [...(seen.get(key(val)) ?? []), r.rowNumber]) }
      for (const [val, at] of seen) if (at.length > 1) for (const n of at) issues.push({ rowNumber: n, column, message: `${val} appears more than once in this file` })
      const vals = [...seen.keys()]
      if (vals.length === 0) continue
      const clash = field === "serial"
        ? [
            ...(await prisma.asset.findMany({ where: { OR: vals.map((s) => ({ serialNumber: { equals: s, mode: "insensitive" as const } })) }, select: { serialNumber: true } })).map((a) => key(a.serialNumber!)),
            ...(await prisma.receivedUnit.findMany({ where: { serialKey: { in: vals }, status: { not: "FAILED_RETURNED" } }, select: { serialKey: true } })).map((u) => u.serialKey!),
          ]
        : (await prisma.asset.findMany({ where: { assetTag: { in: vals } }, select: { assetTag: true } })).map((a) => a.assetTag)
      const taken = new Set(clash)
      for (const r of rows) { const val = r[field]; if (val && taken.has(key(val))) add(r, column, `${val} is already in the system`) }
    }
    // M1: a tag in our own series may not jump far ahead of it (a typo would move the series for good).
    const prefix = await getSetting("format.assetTagPrefix")
    const counter = (await prisma.idCounter.findUnique({ where: { id: "AST" } }))?.value ?? 0
    const inSeries = new RegExp(`^${prefix.replace(/-/g, "\\-")}-(\\d+)$`)
    for (const r of rows) {
      const m = r.tag?.match(inSeries)
      if (m && Number(m[1]) > counter + rows.length + 1000) add(r, "Asset Tag", `${r.tag} is far ahead of the series (next is ${prefix}-${String(counter + 1).padStart(5, "0")}). Check for a typo.`)
    }
    for (const r of rows) {
      const c = cat.get(r.category.toLowerCase())
      if (!c) add(r, "Category", `No active category called "${r.category}"`)
      else {
        r.categoryId = c.id
        if (c.requiresSerial && !r.serial) add(r, "Serial", `${c.name} items need a serial number`)
        if (r.usefulLifeMonths == null) r.usefulLifeMonths = c.defaultUsefulLifeMonths
      }
      if (r.vendor) { r.vendorId = vend.get(r.vendor.toLowerCase()) ?? null; if (!r.vendorId) add(r, "Vendor", `"${r.vendor}" is not on the vendor list. Import vendors first.`) }
      if (r.holderCode) {
        const p = person.get(key(r.holderCode))
        if (!p) add(r, "Holder ID Code", `Nobody has ID Code ${r.holderCode}`)
        else if (!p.isActive) add(r, "Holder ID Code", `${r.holderCode} is deactivated`)
        else r.holderId = p.id
      }
      if (r.warrantyMonths != null && !r.purchaseDate) add(r, "Purchase date", "Needed to work out when the warranty ends")
    }
    return issues
  },
  // One commit must finish inside Vercel's 60 s with the database a network hop away (P5 review I2).
  maxRows: 500,
  summarise: (rows) => ({ items: rows.length, withHolder: rows.filter((r) => r.holderCode).length, newTags: rows.filter((r) => !r.tag).length }),
}

export function previewAssetImport(buffer: Buffer, fileName: string): Promise<ImportPreview<AssetImportRow>> {
  return runPreview(buffer, fileName, spec)
}

/** All rows or none. Holders become acknowledged assignments ("go-live import"). */
export function commitAssetImport(buffer: Buffer, fileName: string, actorId: string): Promise<{ created: number; assigned: number }> {
  return runCommit(buffer, fileName, spec, (rows) =>
    prisma.$transaction(async (tx) => {
      const prefix = await getSetting("format.assetTagPrefix", tx)
      // Given tags in our own series move the counter past them, so QC never issues a duplicate (Focus 3).
      const highest = rows.reduce((max, r) => {
        const m = r.tag?.match(new RegExp(`^${prefix.replace(/[-]/g, "\\-")}-(\\d+)$`))
        return m ? Math.max(max, Number(m[1])) : max
      }, 0)
      if (highest > 0) {
        await tx.idCounter.upsert({ where: { id: "AST" }, update: {}, create: { id: "AST", value: 0 } })
        await tx.$executeRaw`UPDATE "IdCounter" SET "value" = GREATEST("value", ${highest}) WHERE "id" = 'AST'`
      }
      // Reserve every new tag number in one statement instead of one counter call per row.
      const needed = rows.filter((r) => !r.tag).length
      let next = 0
      if (needed > 0) {
        await tx.idCounter.upsert({ where: { id: "AST" }, update: {}, create: { id: "AST", value: 0 } })
        const [{ value }] = await tx.$queryRaw<{ value: number }[]>`UPDATE "IdCounter" SET "value" = "value" + ${needed} WHERE "id" = 'AST' RETURNING "value"`
        next = value - needed
      }
      const now = new Date()
      const assets: Prisma.AssetCreateManyInput[] = []
      const assignments: Prisma.AssetAssignmentCreateManyInput[] = []
      for (const r of rows) {
        const id = randomUUID()
        const purchase = r.purchaseDate ? new Date(`${r.purchaseDate}T00:00:00+06:00`) : null
        const assetTag = r.tag ?? `${prefix}-${String(++next).padStart(5, "0")}`
        assets.push({
          id, assetTag, categoryId: r.categoryId!, name: r.name, brand: r.brand, model: r.model, serialNumber: r.serial,
          source: "GO_LIVE_IMPORT", vendorId: r.vendorId, purchaseCost: r.cost == null ? null : new Prisma.Decimal(r.cost), purchaseDate: purchase,
          warrantyMonths: r.warrantyMonths, warrantyStart: r.warrantyMonths != null ? purchase : null,
          warrantyEnd: r.warrantyMonths != null && purchase ? addMonthsDhaka(purchase, r.warrantyMonths) : null,
          usefulLifeMonths: r.usefulLifeMonths, location: r.location,
        })
        if (r.holderId) assignments.push({ assetId: id, userId: r.holderId, assignedBy: actorId, conditionOut: r.condition, issueNote: "go-live import", acknowledgedAt: now })
      }
      await tx.asset.createMany({ data: assets })
      if (assignments.length) await tx.assetAssignment.createMany({ data: assignments })
      await tx.auditLog.createMany({ data: assets.map((a, i) => ({ entity: "ASSET", entityId: a.id!, action: "IMPORT", changedBy: actorId, after: { assetTag: a.assetTag, holder: rows[i]!.holderCode } })) })
      const assigned = assignments.length
      return { created: rows.length, assigned }
    }, { timeout: 45_000 })
  )
}
