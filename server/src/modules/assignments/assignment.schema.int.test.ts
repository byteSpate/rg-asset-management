import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeDepartment, makeUser } from "../../test/factories"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

async function seed() {
  const dept = await makeDepartment()
  const user = await makeUser({ departmentId: dept.id })
  const cat = await prisma.assetCategory.create({ data: { code: "LAPTOP", name: "Laptop", classification: "IT", qcChecklist: ["x"] } })
  const asset = await prisma.asset.create({ data: { assetTag: "RG-AST-00001", categoryId: cat.id, name: "Laptop", source: "GO_LIVE_IMPORT" } })
  const open = () => prisma.assetAssignment.create({ data: { assetId: asset.id, userId: user.id, assignedBy: user.id, conditionOut: "GOOD" } })
  return { user, asset, open }
}

describe("item life schema guarantees", () => {
  it("one open assignment per item", async () => {
    const s = await seed()
    await s.open()
    await expect(s.open()).rejects.toMatchObject({ code: "P2002" })
  })

  it("a closed assignment can never change, and none is ever deleted", async () => {
    const s = await seed()
    const a = await s.open()
    await prisma.assetAssignment.update({ where: { id: a.id }, data: { returnedAt: new Date(), conditionIn: "GOOD", returnReason: "RETURNED" } })
    await expect(prisma.assetAssignment.update({ where: { id: a.id }, data: { returnNote: "edit" } })).rejects.toThrow()
    await expect(prisma.assetAssignment.delete({ where: { id: a.id } })).rejects.toThrow()
  })

  it("a retired item stays retired, and a correction is never edited", async () => {
    const s = await seed()
    await prisma.asset.update({ where: { id: s.asset.id }, data: { lifecycle: "RETIRED", retiredAt: new Date() } })
    await expect(prisma.asset.update({ where: { id: s.asset.id }, data: { lifecycle: "ACTIVE" } })).rejects.toThrow()
    const c = await prisma.correction.create({ data: { entityType: "ASSET", entityId: s.asset.id, field: "model", oldValue: "a", newValue: "b", reason: "typo", actorId: s.user.id } })
    await expect(prisma.correction.update({ where: { id: c.id }, data: { reason: "x" } })).rejects.toThrow()
  })
})

describe("P6: open assignment facts are frozen too", () => {
  it("the handover note and requisition can't be edited on an open assignment", async () => {
    const s = await seed()
    const a = await s.open()
    await expect(prisma.assetAssignment.update({ where: { id: a.id }, data: { issueNote: "rewritten" } })).rejects.toThrow()
    await prisma.assetAssignment.update({ where: { id: a.id }, data: { acknowledgedAt: new Date() } })
  })
})
