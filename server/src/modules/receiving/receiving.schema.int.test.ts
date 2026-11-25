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
  const req = await prisma.requisition.create({ data: { requesterId: user.id, departmentId: dept.id, categoryId: cat.id, quantity: 1, specification: "s", purpose: "p", stage: "AWAITING_DELIVERY" } })
  const vendor = await prisma.vendor.create({ data: { code: "V-0001", name: "Star Tech", email: "s@star.test", createdBy: user.id } })
  const q = await prisma.quotation.create({ data: { requisitionId: req.id, vendorId: vendor.id, unitPrice: 100, quantity: 1, totalPrice: 100, createdBy: user.id } })
  const po = await prisma.purchaseOrder.create({ data: { poNo: "PO-2026-0001", requisitionId: req.id, vendorId: vendor.id, quotationId: q.id, status: "DRAFT", subtotal: 100, otherCharges: 0, total: 100, deliveryAddress: "Dhaka", createdBy: user.id } })
  const line = await prisma.poLine.create({ data: { poId: po.id, categoryId: cat.id, description: "Laptop", quantity: 1, unitPrice: 100, lineTotal: 100 } })
  const grn = await prisma.goodsReceipt.create({ data: { grnNo: "GRN-2026-0001", poId: po.id, receivedBy: user.id } })
  const unit = (serialKey: string | null = null) => prisma.receivedUnit.create({ data: { receiptId: grn.id, poLineId: line.id, serialKey } })
  return { user, grn, unit }
}

describe("receiving schema guarantees", () => {
  it("a goods receipt can never be deleted", async () => {
    const s = await seed()
    await expect(prisma.goodsReceipt.delete({ where: { id: s.grn.id } })).rejects.toThrow()
  })

  it("a QC inspection can never be edited", async () => {
    const s = await seed()
    const u = await s.unit()
    const i = await prisma.qcInspection.create({ data: { unitId: u.id, inspectorId: s.user.id, checklist: [], result: "PASS" } })
    await expect(prisma.qcInspection.update({ where: { id: i.id }, data: { note: "changed" } })).rejects.toThrow()
  })

  it("a unit's QC outcome is final", async () => {
    const s = await seed()
    const u = await s.unit()
    await prisma.receivedUnit.update({ where: { id: u.id }, data: { status: "PASSED" } })
    await expect(prisma.receivedUnit.update({ where: { id: u.id }, data: { status: "FAILED_RETURNED" } })).rejects.toThrow()
  })

  it("a live serial is unique, but a returned unit's serial can come back", async () => {
    const s = await seed()
    const a = await s.unit("SN1")
    await expect(s.unit("SN1")).rejects.toMatchObject({ code: "P2002" })
    await prisma.receivedUnit.update({ where: { id: a.id }, data: { status: "FAILED_RETURNED" } })
    await s.unit("SN1")
  })
})
