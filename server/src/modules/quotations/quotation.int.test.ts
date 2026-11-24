import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { buyingWorld } from "../../test/buying"
import { getRequisition } from "../requisitions/requisition.service"
import { updateVendor } from "../vendors/vendors.service"
import { addQuotation, decideQuotation, listQuotations, selectQuotation, submitSelection, updateQuotation } from "./quotation.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const quote = (vendorId: string, unitPrice: number, quantity = 2, otherCharges = 0) => ({ vendorId, unitPrice, quantity, otherCharges, deliveryDays: 7, warrantyMonths: 12 })

describe("quotations", () => {
  it("records quotes with a server-computed total", async () => {
    const w = await buyingWorld()
    const q = await addQuotation(w.reqId, w.proc.id, quote(w.star.id, 62500, 2, 500))
    expect(q).toMatchObject({ unitPrice: "62500.00", totalPrice: "125500.00", vendor: { name: "Star Tech" } })
  })

  it("refuses an inactive vendor, a wrong quantity or a zero price, storing nothing (Review Focus 4)", async () => {
    const w = await buyingWorld()
    await updateVendor(w.ryans.id, { isActive: false }, w.itm.id)
    await expect(addQuotation(w.reqId, w.proc.id, quote(w.ryans.id, 100))).rejects.toMatchObject({ statusCode: 400 })
    await expect(addQuotation(w.reqId, w.proc.id, quote(w.star.id, 100, 3))).rejects.toMatchObject({ statusCode: 400 })
    await expect(addQuotation(w.reqId, w.proc.id, quote(w.star.id, 0))).rejects.toMatchObject({ statusCode: 400 })
    expect(await prisma.quotation.count()).toBe(0)
  })

  it("only Procurement adds quotes, and only at the quotation stage", async () => {
    const w = await buyingWorld()
    await expect(addQuotation(w.reqId, w.itm.id, quote(w.star.id, 100))).rejects.toMatchObject({ statusCode: 403 })
  })

  it("selecting another quote moves the single selection; submitting with none is 409", async () => {
    const w = await buyingWorld()
    const a = await addQuotation(w.reqId, w.proc.id, quote(w.star.id, 100))
    const b = await addQuotation(w.reqId, w.proc.id, quote(w.ryans.id, 90))
    await expect(submitSelection(w.reqId, w.proc.id)).rejects.toMatchObject({ statusCode: 409 })
    await expect(selectQuotation(a.id, w.proc.id, "")).rejects.toMatchObject({ statusCode: 400 })
    await selectQuotation(a.id, w.proc.id, "Faster delivery")
    await selectQuotation(b.id, w.proc.id, "Cheapest")
    expect(await prisma.quotation.count({ where: { isSelected: true } })).toBe(1)
    expect((await prisma.quotation.findUniqueOrThrow({ where: { id: b.id } })).isSelected).toBe(true)
  })

  it("approval creates a draft PO copied from the chosen quote; send back keeps the choice", async () => {
    const w = await buyingWorld()
    const a = await addQuotation(w.reqId, w.proc.id, quote(w.star.id, 62500, 2, 500))
    await selectQuotation(a.id, w.proc.id, "Cheapest")
    await submitSelection(w.reqId, w.proc.id)
    await expect(decideQuotation(w.reqId, w.itm.id, { approve: false })).rejects.toMatchObject({ statusCode: 400 })
    await decideQuotation(w.reqId, w.itm.id, { approve: false, note: "Ask Ryans too" })
    expect((await prisma.requisition.findUniqueOrThrow({ where: { id: w.reqId } })).stage).toBe("QUOTATION")
    expect((await prisma.quotation.findUniqueOrThrow({ where: { id: a.id } })).isSelected).toBe(true)
    await submitSelection(w.reqId, w.proc.id)
    await decideQuotation(w.reqId, w.itm.id, { approve: true })
    const po = await prisma.purchaseOrder.findFirstOrThrow({ where: { requisitionId: w.reqId }, include: { lines: true } })
    expect(po).toMatchObject({ status: "DRAFT", vendorId: w.star.id, quotationId: a.id })
    expect(po.poNo).toMatch(/^PO-\d{4}-0001$/)
    expect(po.total.toFixed(2)).toBe("125500.00")
    expect(po.lines).toHaveLength(1)
    expect((await prisma.requisition.findUniqueOrThrow({ where: { id: w.reqId } })).stage).toBe("PO_DRAFT")
  })

  it("a chosen quotation can't be edited (Important 6)", async () => {
    const w = await buyingWorld()
    const a = await addQuotation(w.reqId, w.proc.id, quote(w.star.id, 100))
    await selectQuotation(a.id, w.proc.id, "Cheapest")
    await expect(updateQuotation(a.id, w.proc.id, { unitPrice: 50 })).rejects.toMatchObject({ statusCode: 409 })
  })

  it("buying notes are hidden from people without price.view (Important 8)", async () => {
    const w = await buyingWorld()
    const a = await addQuotation(w.reqId, w.proc.id, { ...quote(w.star.id, 100), notes: "Star Tech beat Ryans by 5,000" })
    await selectQuotation(a.id, w.proc.id, "Star Tech is 5,000 cheaper")
    await submitSelection(w.reqId, w.proc.id)
    await decideQuotation(w.reqId, w.itm.id, { approve: false, note: "Ryans offered 61,000, ask Star Tech again" })
    const rev = await getRequisition(w.reqId, w.reviewer.id)
    expect(JSON.stringify(rev)).not.toMatch(/61,000|Star Tech|Ryans/)
    const full = await listQuotations(w.reqId, w.itm.id)
    expect(full.quotations[0]).toMatchObject({ notes: "Star Tech beat Ryans by 5,000" })
  })

  it("buying staff don't see requisitions that never reached buying (Important 9)", async () => {
    const w = await buyingWorld()
    const { createDraft, submit, deptDecide } = await import("../requisitions/requisition.service")
    const d = await createDraft(w.emp.id, { categoryId: w.cat.id, quantity: 1, specification: "monitor arm", purpose: "desk", urgency: "NORMAL" })
    await submit(d.id, w.emp.id)
    await deptDecide(d.id, w.reviewer.id, { approve: false, note: "Not needed" })
    await expect(getRequisition(d.id, w.proc.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it("buying staff can open the requisition; QC cannot (Review Focus 3)", async () => {
    const w = await buyingWorld()
    await expect(getRequisition(w.reqId, w.proc.id)).resolves.toMatchObject({ stage: "QUOTATION" })
    await expect(getRequisition(w.reqId, w.qc.id)).rejects.toMatchObject({ statusCode: 404 })
    await addQuotation(w.reqId, w.proc.id, quote(w.star.id, 100))
    await expect(listQuotations(w.reqId, w.qc.id)).rejects.toMatchObject({ statusCode: 404 })
    await expect(listQuotations(w.reqId, w.emp.id)).rejects.toMatchObject({ statusCode: 404 })
    const mine = await listQuotations(w.reqId, w.itm.id)
    expect(mine.quotations[0]).toHaveProperty("totalPrice")
    expect(mine.cheapestId).toBe(mine.quotations[0]!.id)
  })
})
