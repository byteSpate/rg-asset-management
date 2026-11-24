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
  const req = await prisma.requisition.create({
    data: { requesterId: user.id, departmentId: dept.id, categoryId: cat.id, quantity: 1, specification: "s", purpose: "p", stage: "QUOTATION" },
  })
  const vendor = await prisma.vendor.create({ data: { code: "V-0001", name: "Star Tech", email: "sales@star.test", createdBy: user.id } })
  const quote = (selected = false) =>
    prisma.quotation.create({ data: { requisitionId: req.id, vendorId: vendor.id, unitPrice: 100, quantity: 1, totalPrice: 100, isSelected: selected, createdBy: user.id } })
  const po = async (status: "DRAFT" | "APPROVED" | "CANCELLED" = "DRAFT") => {
    const q = await quote()
    return prisma.purchaseOrder.create({
      data: { poNo: `PO-2026-${Math.random().toString().slice(2, 6)}`, requisitionId: req.id, vendorId: vendor.id, quotationId: q.id, status, subtotal: 100, otherCharges: 0, total: 100, deliveryAddress: "Dhaka office", createdBy: user.id },
    })
  }
  return { user, cat, req, vendor, quote, po }
}

describe("buying schema guarantees", () => {
  it("only one selected quotation per requisition", async () => {
    const s = await seed()
    await s.quote(true)
    await expect(s.quote(true)).rejects.toMatchObject({ code: "P2002" })
  })

  it("only one non-cancelled PO per requisition", async () => {
    const s = await seed()
    await s.po("CANCELLED")
    await s.po("DRAFT")
    await expect(s.po("DRAFT")).rejects.toMatchObject({ code: "P2002" })
  })

  it("refuses to delete a vendor", async () => {
    const s = await seed()
    await expect(prisma.vendor.delete({ where: { id: s.vendor.id } })).rejects.toThrow(/history/i)
  })

  it("freezes the money of an approved PO but lets its status move on", async () => {
    const s = await seed()
    const p = await s.po("APPROVED")
    await expect(prisma.purchaseOrder.update({ where: { id: p.id }, data: { total: 999 } })).rejects.toThrow(/frozen/i)
    const sent = await prisma.purchaseOrder.update({ where: { id: p.id }, data: { status: "SENT", sentAt: new Date(), sendCount: 1 } })
    expect(sent.status).toBe("SENT")
  })

  it("a PO dispatch record can never change", async () => {
    const s = await seed()
    const p = await s.po("APPROVED")
    const d = await prisma.poDispatch.create({ data: { poId: p.id, to: "sales@star.test", cc: [], kind: "SEND", status: "SENT", sentBy: s.user.id, sentAt: new Date() } })
    await expect(prisma.poDispatch.update({ where: { id: d.id }, data: { status: "FAILED" } })).rejects.toThrow(/history/i)
  })
})
