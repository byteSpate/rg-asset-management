import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../core/pdf", async (orig) => ({ ...(await orig<typeof import("../../core/pdf")>()), renderPdf: vi.fn(async () => Buffer.from("%PDF-1.4 test")) }))

import prisma from "../../config/prisma"
import { acknowledge, handover } from "../../modules/assignments/assignment.service"
import { registerLeaverHook } from "../../modules/assignments/leaver"
import { decidePo, submitPo } from "../../modules/purchaseOrders/po.service"
import { inspect } from "../../modules/qc/qc.service"
import { addQuotation, decideQuotation, selectQuotation, submitSelection } from "../../modules/quotations/quotation.service"
import { receive } from "../../modules/receiving/receiving.service"
import { cancel, createDraft, deptDecide, itDecide, submit } from "../../modules/requisitions/requisition.service"
import { deactivateUser } from "../../modules/users/users.service"
import { buyingWorld } from "../buying"
import { resetDb } from "../db"
import { handoverWorld, makeAsset } from "../items"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())
registerLeaverHook()

const ok = [{ item: "Powers on", ok: true }]
const bad = [{ item: "Powers on", ok: false }]

/** The stage history is one unbroken line: each entry starts when the previous one ended; at most one is open. */
async function expectCleanHistory(reqId: string, last: string, path?: string[]) {
  const entries = await prisma.requisitionStageEntry.findMany({ where: { requisitionId: reqId }, orderBy: { enteredAt: "asc" } })
  if (path) expect(entries.map((e) => e.stage)).toEqual(path)
  for (let i = 1; i < entries.length; i++) expect(entries[i]!.enteredAt.getTime(), `entry ${i}`).toBe(entries[i - 1]!.leftAt!.getTime())
  expect(entries.filter((e) => !e.leftAt).length).toBeLessThanOrEqual(1)
  const req = await prisma.requisition.findUniqueOrThrow({ where: { id: reqId } })
  expect(req.stage).toBe(last)
  if (["CLOSED", "CANCELLED", "REJECTED"].includes(last)) {
    expect(entries.every((e) => e.leftAt)).toBe(true)
    expect(await prisma.asset.count({ where: { reservedForRequisitionId: reqId } })).toBe(0)
  }
}

async function bought(quantity: number) {
  const w = await buyingWorld(quantity)
  const q = await addQuotation(w.reqId, w.proc.id, { vendorId: w.star.id, unitPrice: 62500, quantity, otherCharges: 0, warrantyMonths: 12 })
  await selectQuotation(q.id, w.proc.id, "Cheapest")
  await submitSelection(w.reqId, w.proc.id)
  await decideQuotation(w.reqId, w.itm.id, { approve: true })
  const po = await prisma.purchaseOrder.findFirstOrThrow({ where: { requisitionId: w.reqId } })
  await submitPo(po.id, w.proc.id)
  const sent = await decidePo(po.id, w.itm.id, { approve: true })
  expect(sent.sendStatus).toBe("LOGGED")
  const ito = await prisma.user.create({ data: { idCode: "RG-ITO", email: "ito@flow.test", fullName: "IT Officer", role: "IT_OFFICER", departmentId: w.itm.departmentId, passwordHash: "x" } })
  return { ...w, poId: po.id, ito }
}

describe("full flows (P6)", () => {
  it("from store: request → checks → from store → handover → acknowledged → closed", async () => {
    const w = await handoverWorld(1)
    const a = await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    await acknowledge(a.id, w.emp.id)
    await expectCleanHistory(w.reqId, "CLOSED", ["DRAFT", "DEPT_REVIEW", "IT_DECISION", "AWAITING_HANDOVER"])
  })

  it("purchase, happy: quotes → PO sent → received → QC pass → handover → closed", async () => {
    const w = await bought(2)
    const r = await receive(w.poId, w.store.id, { units: [{ serialNumber: "F1" }, { serialNumber: "F2" }] })
    for (const u of r.units) await inspect(u.id, w.qc.id, { checklist: ok, result: "PASS" })
    const items = await prisma.asset.findMany({ where: { reservedForRequisitionId: w.reqId } })
    for (const it of items) await handover(w.reqId, w.ito.id, { assetId: it.id, conditionOut: "NEW" })
    await expectCleanHistory(w.reqId, "CLOSED", ["DRAFT", "DEPT_REVIEW", "IT_DECISION", "QUOTATION", "QUOTE_APPROVAL", "PO_DRAFT", "PO_APPROVAL", "AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER"])
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: w.poId } })).status).toBe("RECEIVED")
  })

  it("purchase with a QC fail: fail → replacement → pass → closed; PO received", async () => {
    const w = await bought(1)
    const r1 = await receive(w.poId, w.store.id, { units: [{ serialNumber: "G1" }] })
    await inspect(r1.units[0]!.id, w.qc.id, { checklist: bad, result: "FAIL", note: "Dead on arrival" })
    const r2 = await receive(w.poId, w.store.id, { units: [{ serialNumber: "G2" }] })
    const { asset } = await inspect(r2.units[0]!.id, w.qc.id, { checklist: ok, result: "PASS" })
    await handover(w.reqId, w.ito.id, { assetId: asset!.id, conditionOut: "NEW" })
    await expectCleanHistory(w.reqId, "CLOSED", ["DRAFT", "DEPT_REVIEW", "IT_DECISION", "QUOTATION", "QUOTE_APPROVAL", "PO_DRAFT", "PO_APPROVAL", "AWAITING_DELIVERY", "QC", "AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER"])
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: w.poId } })).status).toBe("RECEIVED")
  })

  it("stops: department rejects; IT Manager cancels after the PO went out; the requester leaves", async () => {
    // Rejected with its reason.
    const w = await handoverWorld(1)
    const d = await createDraft(w.emp.id, { categoryId: w.cat.id, quantity: 1, specification: "x", purpose: "y", urgency: "NORMAL" })
    await submit(d.id, w.emp.id)
    await deptDecide(d.id, w.reviewer.id, { approve: false, note: "Budget is used up" })
    await expectCleanHistory(d.id, "REJECTED")
    expect((await prisma.requisition.findUniqueOrThrow({ where: { id: d.id } })).rejectionReason).toBe("Budget is used up")
    // The requester leaves with one requisition reserved from the store.
    const spare = await makeAsset(w.cat.id)
    const e = await createDraft(w.emp.id, { categoryId: w.cat.id, quantity: 1, specification: "x", purpose: "y", urgency: "NORMAL" })
    await submit(e.id, w.emp.id)
    await deptDecide(e.id, w.reviewer.id, { approve: true })
    await itDecide(e.id, w.itm.id, { decision: "FROM_STORE", assetIds: [spare.id] })
    await deactivateUser(w.emp.id, w.admin.id)
    await expectCleanHistory(e.id, "CANCELLED")
    await expectCleanHistory(w.reqId, "CANCELLED")
  })

  it("stops: IT Manager cancels after the PO was sent; the PO stays SENT and Procurement is told", async () => {
    const w = await bought(1)
    await cancel(w.reqId, w.itm.id, "Vendor can't supply in time")
    await expectCleanHistory(w.reqId, "CANCELLED")
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: w.poId } })).status).toBe("SENT")
    expect(await prisma.notification.count({ where: { userId: w.proc.id, kind: "PO_SENT_REQ_CANCELLED" } })).toBe(1)
  })
})
