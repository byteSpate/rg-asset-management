import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeDepartment, makeUser } from "../../test/factories"
import { expectExampleImportsCleanly } from "../../core/import/import.testkit"
import { ASSET_IMPORT_COLUMNS, assetImportSamples, commitAssetImport, previewAssetImport } from "./assets.import"
import { commitVendorImport, previewVendorImport, VENDOR_IMPORT_COLUMNS, vendorImportSamples } from "./vendors.import"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const csv = (headers: string[], rows: string[][]) => Buffer.from([headers, ...rows].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n"))
const ITEM_HEADERS = ASSET_IMPORT_COLUMNS.map((c) => c.header)
const row = (o: Record<string, string>) => ITEM_HEADERS.map((h) => o[h] ?? "")

async function world() {
  const it = await makeDepartment("IT", "Information Technology")
  const admin = await makeUser({ role: "SYS_ADMIN", departmentId: it.id })
  const holder = await makeUser({ departmentId: it.id, idCode: "RG-1042" })
  const gone = await makeUser({ departmentId: it.id, idCode: "RG-9999", isActive: false })
  await prisma.assetCategory.create({ data: { code: "LAPTOP", name: "Laptop", classification: "IT", qcChecklist: ["Powers on"], defaultUsefulLifeMonths: 36 } })
  await prisma.assetCategory.create({ data: { code: "CHAIR", name: "Chair", classification: "NON_IT", requiresSerial: false, qcChecklist: ["Stable"] } })
  const { createVendor } = await import("../vendors/vendors.service")
  await createVendor({ name: "Star Tech", email: "s@star.test" }, admin.id)
  return { admin, holder, gone }
}

describe("go-live import", () => {
  it("the example files import cleanly", async () => {
    await world()
    await expectExampleImportsCleanly({ columns: ASSET_IMPORT_COLUMNS, sampleRows: assetImportSamples(), preview: previewAssetImport })
    await expectExampleImportsCleanly({ columns: VENDOR_IMPORT_COLUMNS, sampleRows: vendorImportSamples(), preview: previewVendorImport })
  })

  it("items: holders become acknowledged assignments; tags continue the series; warranty end is computed", async () => {
    const w = await world()
    const file = csv(ITEM_HEADERS, [
      row({ Category: "Laptop", Name: "HP EliteBook 840", Serial: "5CG1", "Purchase date": "2025-06-01", "Purchase cost": "98000", Vendor: "Star Tech", "Warranty months": "18", "Holder ID Code": "rg-1042", Condition: "Fair" }),
      row({ Category: "CHAIR", Name: "Office chair", "Asset Tag": "RG-AST-00040", Location: "Floor 3" }),
    ])
    const r = await commitAssetImport(file, "items.csv", w.admin.id)
    expect(r).toEqual({ created: 2, assigned: 1 })
    const laptop = await prisma.asset.findFirstOrThrow({ where: { serialNumber: "5CG1" }, include: { assignments: true } })
    expect(laptop).toMatchObject({ source: "GO_LIVE_IMPORT", usefulLifeMonths: 36 })
    expect(laptop.warrantyEnd?.toISOString().slice(0, 10)).toBe("2026-11-30")
    expect(laptop.assignments[0]).toMatchObject({ userId: w.holder.id, conditionOut: "FAIR", issueNote: "go-live import" })
    expect(laptop.assignments[0]!.acknowledgedAt).not.toBeNull()
    // Focus 3: the next QC tag never collides with an imported one.
    const { nextNumber } = await import("../../core/ids")
    const next = await prisma.$transaction((tx) => nextNumber(tx, "AST"))
    expect(laptop.assetTag).toBe("RG-AST-00041")
    expect(next).toBe("RG-AST-00042")
  })

  it("Focus 2: a clashing serial or an unknown/inactive holder is an issue on that row, and nothing is imported", async () => {
    const w = await world()
    await prisma.asset.create({ data: { assetTag: "RG-AST-00001", categoryId: (await prisma.assetCategory.findFirstOrThrow({ where: { code: "LAPTOP" } })).id, name: "x", serialNumber: "ABC-1", source: "GO_LIVE_IMPORT" } })
    const file = csv(ITEM_HEADERS, [
      row({ Category: "Laptop", Name: "A", Serial: "abc-1" }),
      row({ Category: "Laptop", Name: "B", Serial: "N2", "Holder ID Code": "RG-9999" }),
      row({ Category: "Laptop", Name: "C", Serial: "N3", "Holder ID Code": "RG-0000" }),
      row({ Category: "Laptop", Name: "D", Serial: "N4" }),
      row({ Category: "Laptop", Name: "E", Serial: "n4" }),
      row({ Category: "Laptop", Name: "F" }),
    ])
    const p = await previewAssetImport(file, "items.csv")
    const at = (n: number) => p.issues.filter((i) => i.rowNumber === n).map((i) => i.column)
    expect(at(2)).toContain("Serial")
    expect(at(3)).toContain("Holder ID Code")
    expect(at(4)).toContain("Holder ID Code")
    expect(at(5)).toContain("Serial")
    expect(at(6)).toContain("Serial")
    expect(at(7)).toContain("Serial")
    await expect(commitAssetImport(file, "items.csv", w.admin.id)).rejects.toMatchObject({ statusCode: 400 })
    expect(await prisma.asset.count()).toBe(1)
    void w.gone
  })

  it("vendors: codes are issued; a name already on the list is an issue", async () => {
    const w = await world()
    const h = VENDOR_IMPORT_COLUMNS.map((c) => c.header)
    const ok = csv(h, [["Ryans Computers", "b2b@ryans.test", "", "", "", "", ""]])
    expect(await commitVendorImport(ok, "v.csv", w.admin.id)).toEqual({ created: 1 })
    expect((await prisma.vendor.findFirstOrThrow({ where: { name: "Ryans Computers" } })).code).toBe("V-0002")
    const dup = await previewVendorImport(csv(h, [["star tech", "x@y.test", "", "", "", "", ""]]), "v.csv")
    expect(dup.issues.map((i) => i.column)).toEqual(["Name"])
  })
})

describe("P5 review fixes", () => {
  it("I2: a 400-row item import with holders commits well inside Vercel's limit, one counter round trip", async () => {
    const w = await world()
    const rows = Array.from({ length: 400 }, (_, i) => row({ Category: "Laptop", Name: `Laptop ${i}`, Serial: `BULK-${i}`, "Purchase date": "2025-06-01", "Warranty months": "12", "Holder ID Code": i % 2 ? "RG-1042" : "" }))
    const started = Date.now()
    const r = await commitAssetImport(csv(ITEM_HEADERS, rows), "bulk.csv", w.admin.id)
    const ms = Date.now() - started
    expect(r).toEqual({ created: 400, assigned: 200 })
    expect(ms).toBeLessThan(8000)
    expect(await prisma.auditLog.count({ where: { action: "IMPORT", entity: "ASSET" } })).toBe(400)
    const tags = (await prisma.asset.findMany({ select: { assetTag: true }, orderBy: { assetTag: "asc" } })).map((a) => a.assetTag)
    expect(tags[0]).toBe("RG-AST-00001")
    expect(tags[399]).toBe("RG-AST-00400")
  }, 60_000)

  it("I2: an item file over 500 rows is refused with a clear message (one import must fit in one 60 s request)", async () => {
    await world()
    const rows = Array.from({ length: 501 }, (_, i) => row({ Category: "Chair", Name: `Chair ${i}` }))
    await expect(previewAssetImport(csv(ITEM_HEADERS, rows), "big.csv")).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("500") })
  })

  it("M1: an in-series tag far beyond the counter is a row issue, not a 500 or a jump in the series", async () => {
    await world()
    const p = await previewAssetImport(csv(ITEM_HEADERS, [row({ Category: "Chair", Name: "Chair", "Asset Tag": "RG-AST-3000000000" })]), "x.csv")
    expect(p.issues.map((i) => i.column)).toEqual(["Asset Tag"])
  })
})
