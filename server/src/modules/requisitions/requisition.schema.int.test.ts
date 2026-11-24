import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

async function seedRequisition() {
  const dept = await prisma.department.create({ data: { code: "IT", name: "Information Technology" } })
  const user = await prisma.user.create({
    data: { idCode: "E-1", fullName: "Ema", email: "ema@example.com", passwordHash: "x", role: "EMPLOYEE", departmentId: dept.id },
  })
  const cat = await prisma.assetCategory.create({
    data: { code: "LAPTOP", name: "Laptop", classification: "IT", qcChecklist: ["Powers on"] },
  })
  return prisma.requisition.create({
    data: {
      requesterId: user.id, departmentId: dept.id, categoryId: cat.id, quantity: 1,
      specification: "14 inch", purpose: "Work", stage: "DEPT_REVIEW",
    },
  })
}

describe("requisition schema guarantees (D-18)", () => {
  it("refuses a second open stage entry for one requisition", async () => {
    const req = await seedRequisition()
    await prisma.requisitionStageEntry.create({ data: { requisitionId: req.id, stage: "DRAFT", holderRole: "EMPLOYEE", enteredAt: new Date() } })
    await expect(
      prisma.requisitionStageEntry.create({ data: { requisitionId: req.id, stage: "DEPT_REVIEW", holderRole: "DEPT_REVIEWER", enteredAt: new Date() } })
    ).rejects.toMatchObject({ code: "P2002" })
  })

  it("refuses to delete a requisition", async () => {
    const req = await seedRequisition()
    await expect(prisma.requisition.delete({ where: { id: req.id } })).rejects.toThrow(/history/i)
  })

  it("refuses to update a closed stage entry", async () => {
    const req = await seedRequisition()
    const e = await prisma.requisitionStageEntry.create({
      data: { requisitionId: req.id, stage: "DRAFT", holderRole: "EMPLOYEE", enteredAt: new Date(), leftAt: new Date() },
    })
    await expect(prisma.requisitionStageEntry.update({ where: { id: e.id }, data: { note: "changed" } })).rejects.toThrow(/history/i)
  })

  it("allows closing the open entry", async () => {
    const req = await seedRequisition()
    const e = await prisma.requisitionStageEntry.create({ data: { requisitionId: req.id, stage: "DRAFT", holderRole: "EMPLOYEE", enteredAt: new Date() } })
    const closed = await prisma.requisitionStageEntry.update({ where: { id: e.id }, data: { leftAt: new Date(), exitAction: "SUBMITTED" } })
    expect(closed.leftAt).not.toBeNull()
  })

  it("refuses to delete an asset", async () => {
    const req = await seedRequisition()
    const a = await prisma.asset.create({ data: { assetTag: "RG-AST-00001", categoryId: req.categoryId, name: "Laptop", source: "GO_LIVE_IMPORT" } })
    await expect(prisma.asset.delete({ where: { id: a.id } })).rejects.toThrow(/history/i)
  })
})
