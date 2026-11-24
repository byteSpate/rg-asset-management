import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

const mail = vi.hoisted(() => ({ status: "LOGGED" as "SENT" | "LOGGED" | "FAILED" }))
vi.mock("../../core/pdf", async (orig) => ({ ...(await orig<typeof import("../../core/pdf")>()), renderPdf: vi.fn(async () => Buffer.from("%PDF-1.4 test")) }))
vi.mock("../../core/mailer", async (orig) => {
  const real = await orig<typeof import("../../core/mailer")>()
  return {
    ...real,
    sendMail: vi.fn(async (d: Parameters<typeof real.sendMail>[0]) => {
      const { default: prisma } = await import("../../config/prisma")
      const row = await prisma.emailDispatch.create({ data: { to: d.to, kind: d.kind, subject: d.subject, status: mail.status, entity: d.entity ?? null, entityId: d.entityId ?? null } })
      return { status: mail.status, dispatchId: row.id }
    }),
  }
})

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { buyingWorld } from "../../test/buying"
import { addQuotation, decideQuotation, selectQuotation, submitSelection } from "../quotations/quotation.service"
import { cancel } from "../requisitions/requisition.service"
import { decidePo, getPo, reopenQuotes, resendPo, sendPo, submitPo, updatePo } from "./po.service"

beforeEach(async () => {
  mail.status = "LOGGED"
  await resetDb()
})
afterAll(() => prisma.$disconnect())

async function atPoDraft() {
  const w = await buyingWorld()
  const q = await addQuotation(w.reqId, w.proc.id, { vendorId: w.star.id, unitPrice: 62500, quantity: 2, otherCharges: 500 })
  await selectQuotation(q.id, w.proc.id, "Cheapest")
  await submitSelection(w.reqId, w.proc.id)
  await decideQuotation(w.reqId, w.itm.id, { approve: true })
  const po = await prisma.purchaseOrder.findFirstOrThrow({ where: { requisitionId: w.reqId } })
  return { ...w, poId: po.id }
}
const stage = async (id: string) => (await prisma.requisition.findUniqueOrThrow({ where: { id } })).stage
const status = async (id: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id } })).status

describe("purchase orders", () => {
  it("draft → submit → send back with a note → editable again", async () => {
    const w = await atPoDraft()
    await updatePo(w.poId, w.proc.id, { deliveryAddress: "Rising Group, Gulshan office", terms: "Within 7 days" })
    await submitPo(w.poId, w.proc.id)
    expect(await stage(w.reqId)).toBe("PO_APPROVAL")
    await expect(updatePo(w.poId, w.proc.id, { terms: "x" })).rejects.toMatchObject({ statusCode: 409 })
    await expect(decidePo(w.poId, w.itm.id, { approve: false })).rejects.toMatchObject({ statusCode: 400 })
    await decidePo(w.poId, w.itm.id, { approve: false, note: "Add the warranty terms" })
    expect(await stage(w.reqId)).toBe("PO_DRAFT")
    expect(await status(w.poId)).toBe("DRAFT")
    await updatePo(w.poId, w.proc.id, { terms: "Within 7 days, 12 months warranty" })
  })

  it("approve emails the vendor once, CCs Procurement, and moves to awaiting delivery", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    const r = await decidePo(w.poId, w.itm.id, { approve: true })
    expect(r.sendStatus).toBe("LOGGED") // MAIL_MODE=log in tests: recorded, not emailed
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: w.poId }, include: { dispatches: true } })
    expect(po).toMatchObject({ status: "SENT", sendCount: 1, sentTo: "sales@star.test" })
    expect(po.dispatches).toHaveLength(1)
    expect(po.dispatches[0]).toMatchObject({ kind: "SEND", cc: [w.proc.email] })
    expect(await stage(w.reqId)).toBe("AWAITING_DELIVERY")
    expect(await prisma.emailDispatch.count({ where: { kind: "PO", to: "sales@star.test" } })).toBe(1)
  })

  it("two approvals at once: one wins, exactly one email (Review Focus 1)", async () => {
    const w = await atPoDraft()
    const second = await prisma.user.create({ data: { idCode: "ITM-2", fullName: "Second IT Manager", email: "itm2@rising.test", passwordHash: "x", role: "IT_MANAGER", departmentId: w.itm.departmentId } })
    await submitPo(w.poId, w.proc.id)
    const results = await Promise.allSettled([decidePo(w.poId, w.itm.id, { approve: true }), decidePo(w.poId, second.id, { approve: true })])
    expect(results.filter((x) => x.status === "rejected")).toHaveLength(1)
    expect((results.find((x) => x.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409 })
    expect(await prisma.poDispatch.count({ where: { poId: w.poId } })).toBe(1)
  })

  it("a failed send keeps the PO approved; retry sends once; a second retry is 409 (Review Focus 2)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    mail.status = "FAILED"
    const r = await decidePo(w.poId, w.itm.id, { approve: true })
    expect(r.sendStatus).toBe("FAILED")
    expect(await status(w.poId)).toBe("APPROVED")
    expect(await stage(w.reqId)).toBe("AWAITING_DELIVERY")
    mail.status = "SENT"
    expect((await sendPo(w.poId, w.proc.id, "SEND")).status).toBe("SENT")
    expect(await status(w.poId)).toBe("SENT")
    await expect(sendPo(w.poId, w.proc.id, "SEND")).rejects.toMatchObject({ statusCode: 409 })
    expect(await prisma.poDispatch.count({ where: { poId: w.poId, status: { in: ["SENT", "LOGGED"] } } })).toBe(1)
  })

  it("resend needs a note and a sent PO, and is recorded separately", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    await decidePo(w.poId, w.itm.id, { approve: true })
    await expect(resendPo(w.poId, w.proc.id, "")).rejects.toMatchObject({ statusCode: 400 })
    await resendPo(w.poId, w.proc.id, "Vendor lost the first email")
    const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: w.poId }, include: { dispatches: { orderBy: { sentAt: "asc" } } } })
    expect(po.sendCount).toBe(2)
    expect(po.dispatches.map((d) => d.kind)).toEqual(["SEND", "RESEND"])
  })

  it("reopening quotations cancels the draft PO and goes back to Procurement", async () => {
    const w = await atPoDraft()
    await expect(reopenQuotes(w.poId, w.proc.id, "")).rejects.toMatchObject({ statusCode: 400 })
    await reopenQuotes(w.poId, w.proc.id, "Price changed")
    expect(await status(w.poId)).toBe("CANCELLED")
    expect(await stage(w.reqId)).toBe("QUOTATION")
  })

  it("cancelling the requisition cancels an unsent PO but leaves a sent one (Review Focus 5)", async () => {
    const a = await atPoDraft()
    await submitPo(a.poId, a.proc.id)
    await cancel(a.reqId, a.itm.id, "No longer needed")
    expect(await status(a.poId)).toBe("CANCELLED")

    await resetDb()
    const b = await atPoDraft()
    await submitPo(b.poId, b.proc.id)
    await decidePo(b.poId, b.itm.id, { approve: true })
    await cancel(b.reqId, b.itm.id, "Vendor cannot supply")
    expect(await status(b.poId)).toBe("SENT")
  })

  it("a send whose outcome is unknown blocks a plain retry (Critical 1)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    mail.status = "FAILED"
    await decidePo(w.poId, w.itm.id, { approve: true })
    // The email went out but recording it was lost (function killed after SMTP accepted it).
    await prisma.emailDispatch.create({ data: { to: "sales@star.test", kind: "PO", subject: "PO", status: "SENT", entity: "PO", entityId: w.poId } })
    mail.status = "SENT"
    await expect(sendPo(w.poId, w.proc.id, "SEND")).rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/unknown/i) })
    expect(await getPo(w.poId, w.proc.id)).toMatchObject({ sendUnknown: true, can: { retrySend: false } })
  })

  it("a fresh send claim blocks a second send (Critical 1)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    mail.status = "FAILED"
    await decidePo(w.poId, w.itm.id, { approve: true })
    await prisma.purchaseOrder.update({ where: { id: w.poId }, data: { sendClaimedAt: new Date() } })
    await expect(sendPo(w.poId, w.proc.id, "SEND")).rejects.toMatchObject({ statusCode: 409 })
  })

  it("approval still succeeds when making the PDF fails, and records a failed send (Important 2)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    const pdf = await import("../../core/pdf")
    vi.mocked(pdf.renderPdf).mockRejectedValueOnce(new Error("Chromium missing"))
    const r = await decidePo(w.poId, w.itm.id, { approve: true })
    expect(r.sendStatus).toBe("FAILED")
    expect(await status(w.poId)).toBe("APPROVED")
    expect(await prisma.poDispatch.count({ where: { poId: w.poId, status: "FAILED" } })).toBe(1)
  })

  it("notifications carry no amounts or vendor names (Important 3)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    await decidePo(w.poId, w.itm.id, { approve: true })
    const notes = await prisma.notification.findMany({ where: { kind: { startsWith: "PO_" } } })
    expect(notes.length).toBeGreaterThan(0)
    for (const n of notes) expect(`${n.title} ${n.body ?? ""}`).not.toMatch(/৳|Star Tech|125/)
  })

  it("Store can open the requisition once it awaits delivery (Important 4)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    await decidePo(w.poId, w.itm.id, { approve: true })
    const { getRequisition } = await import("../requisitions/requisition.service")
    await expect(getRequisition(w.reqId, w.store.id)).resolves.toMatchObject({ stage: "AWAITING_DELIVERY" })
  })

  it("a sent PO keeps the vendor details it was sent with (Important 5)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    await decidePo(w.poId, w.itm.id, { approve: true })
    await prisma.vendor.update({ where: { id: w.star.id }, data: { name: "Star Tech Renamed", email: "new@star.test" } })
    expect(await getPo(w.poId, w.proc.id)).toMatchObject({ vendor: { name: "Star Tech", email: "sales@star.test" } })
    await resendPo(w.poId, w.proc.id, "Vendor asked again")
    expect((await prisma.poDispatch.findFirstOrThrow({ where: { poId: w.poId, kind: "RESEND" } })).to).toBe("sales@star.test")
  })

  it("cancelling with a sent PO tells Procurement the vendor already has it (Important 10)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    await decidePo(w.poId, w.itm.id, { approve: true })
    await cancel(w.reqId, w.itm.id, "Vendor cannot supply")
    const n = await prisma.notification.findFirst({ where: { userId: w.proc.id, kind: "PO_SENT_REQ_CANCELLED" } })
    expect(n?.title).toMatch(/already sent/i)
  })

  it("cancelling with an approved but unsent PO cancels it (Review Focus 5)", async () => {
    const w = await atPoDraft()
    await submitPo(w.poId, w.proc.id)
    mail.status = "FAILED"
    await decidePo(w.poId, w.itm.id, { approve: true })
    await cancel(w.reqId, w.itm.id, "Not needed")
    expect(await status(w.poId)).toBe("CANCELLED")
  })

  it("only people with price.view may open a PO", async () => {
    const w = await atPoDraft()
    await expect(getPo(w.poId, w.qc.id)).rejects.toMatchObject({ statusCode: 403 })
    await expect(getPo(w.poId, w.emp.id)).rejects.toMatchObject({ statusCode: 403 })
    expect(await getPo(w.poId, w.proc.id)).toMatchObject({ total: "125500.00", vendor: { name: "Star Tech" } })
  })
})
