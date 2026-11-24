import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { sendMail } from "../../core/mailer"
import { emitNotification } from "../../core/notify"
import { renderLetterhead, renderPdf } from "../../core/pdf"
import { getAccess, holdersOf, type Access } from "../../core/permissions.service"
import type { PoDispatchKind, PoStatus, Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { link, moveStage, requireNote, sendAll } from "../requisitions/requisition.service"
import { formatBdt, renderPoHtml, type PoForPdf } from "./po.pdf"

const include = {
  vendor: true,
  requisition: { select: { id: true, refNo: true, stage: true } },
  lines: true,
  dispatches: { orderBy: { sentAt: "asc" } },
} satisfies Prisma.PurchaseOrderInclude

type FullPo = Prisma.PurchaseOrderGetPayload<{ include: typeof include }>

export interface PoView {
  id: string
  poNo: string
  status: PoStatus
  requisition: { id: string; refNo: string | null; stage: string }
  vendor: { id: string; code: string; name: string; email: string; address: string | null; contactPerson: string | null }
  lines: { description: string; quantity: number; unitPrice: string; lineTotal: string }[]
  subtotal: string
  otherCharges: string
  total: string
  deliveryAddress: string
  terms: string | null
  createdAt: string
  approvedAt: string | null
  approvedByName: string | null
  sentAt: string | null
  sentTo: string | null
  sendCount: number
  dispatches: { kind: PoDispatchKind; to: string; cc: string[]; status: string; sentAt: string; sentByName: string | null; note: string | null }[]
  can: { edit: boolean; submit: boolean; decide: boolean; retrySend: boolean; resend: boolean; reopenQuotes: boolean }
}

function mayView(access: Access): boolean {
  const p = access.permissions
  return p.has("price.view") && (p.has("po.manage") || p.has("po.approve") || p.has("requisition.view_all"))
}

async function namesOf(ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))]
  const users = unique.length ? await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } }) : []
  return new Map(users.map((u) => [u.id, u.fullName]))
}

async function toView(po: FullPo, access: Access): Promise<PoView> {
  const names = await namesOf([po.approvedBy, ...po.dispatches.map((d) => d.sentBy)])
  const p = access.permissions
  return {
    id: po.id,
    poNo: po.poNo,
    status: po.status,
    requisition: { id: po.requisition.id, refNo: po.requisition.refNo, stage: po.requisition.stage },
    vendor: { id: po.vendor.id, code: po.vendor.code, name: po.vendor.name, email: po.vendor.email, address: po.vendor.address, contactPerson: po.vendor.contactPerson },
    lines: po.lines.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice.toFixed(2), lineTotal: l.lineTotal.toFixed(2) })),
    subtotal: po.subtotal.toFixed(2),
    otherCharges: po.otherCharges.toFixed(2),
    total: po.total.toFixed(2),
    deliveryAddress: po.deliveryAddress,
    terms: po.terms,
    createdAt: po.createdAt.toISOString(),
    approvedAt: po.approvedAt?.toISOString() ?? null,
    approvedByName: po.approvedBy ? (names.get(po.approvedBy) ?? null) : null,
    sentAt: po.sentAt?.toISOString() ?? null,
    sentTo: po.sentTo,
    sendCount: po.sendCount,
    dispatches: po.dispatches.map((d) => ({ kind: d.kind, to: d.to, cc: d.cc, status: d.status, sentAt: d.sentAt.toISOString(), sentByName: names.get(d.sentBy) ?? null, note: d.note })),
    can: {
      edit: po.status === "DRAFT" && p.has("po.manage"),
      submit: po.status === "DRAFT" && p.has("po.manage"),
      decide: po.status === "PENDING_APPROVAL" && p.has("po.approve"),
      retrySend: po.status === "APPROVED" && (p.has("po.manage") || p.has("po.approve")),
      resend: po.status === "SENT" && p.has("po.manage"),
      reopenQuotes: po.status === "DRAFT" && p.has("po.manage"),
    },
  }
}

async function load(id: string): Promise<FullPo> {
  const po = await prisma.purchaseOrder.findUnique({ where: { id }, include })
  if (!po) throw new AppError(404, "Purchase order not found")
  return po
}

async function need(actorId: string, key: "po.manage" | "po.approve", message: string): Promise<Access> {
  const access = await getAccess(actorId)
  if (!access.permissions.has(key)) throw new AppError(403, message)
  return access
}

export async function getPo(id: string, viewerId: string): Promise<PoView> {
  const access = await getAccess(viewerId)
  if (!mayView(access)) throw new AppError(403, "You can't see purchase orders.")
  return toView(await load(id), access)
}

export interface PoRow {
  id: string
  poNo: string
  status: PoStatus
  vendorName: string
  total: string
  requisitionRef: string | null
  createdAt: string
}

export async function listPos(viewerId: string, filter: { status?: PoStatus }): Promise<PoRow[]> {
  const access = await getAccess(viewerId)
  if (!mayView(access)) throw new AppError(403, "You can't see purchase orders.")
  const rows = await prisma.purchaseOrder.findMany({
    where: filter.status ? { status: filter.status } : {},
    include: { vendor: { select: { name: true } }, requisition: { select: { refNo: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  })
  return rows.map((r) => ({ id: r.id, poNo: r.poNo, status: r.status, vendorName: r.vendor.name, total: r.total.toFixed(2), requisitionRef: r.requisition.refNo, createdAt: r.createdAt.toISOString() }))
}

export async function updatePo(id: string, actorId: string, patch: { deliveryAddress?: string; terms?: string | null }): Promise<PoView> {
  const access = await need(actorId, "po.manage", "Only Procurement prepares purchase orders.")
  await prisma.$transaction(async (tx) => {
    const changed = await tx.purchaseOrder.updateMany({
      where: { id, status: "DRAFT" },
      data: {
        ...(patch.deliveryAddress !== undefined ? { deliveryAddress: patch.deliveryAddress.trim() } : {}),
        ...(patch.terms !== undefined ? { terms: patch.terms?.trim() || null } : {}),
      },
    })
    if (changed.count === 0) throw new AppError(409, "Only a draft purchase order can be edited.")
    await writeAudit(tx, { entity: "PO", entityId: id, action: "UPDATE", changedBy: actorId })
  })
  return toView(await load(id), access)
}

async function poStatusMove(tx: Prisma.TransactionClient, id: string, from: PoStatus, to: PoStatus, data: Prisma.PurchaseOrderUpdateManyMutationInput = {}) {
  const changed = await tx.purchaseOrder.updateMany({ where: { id, status: from }, data: { ...data, status: to } })
  if (changed.count === 0) throw new AppError(409, "This purchase order has already moved on. Refresh to see where it is now.")
}

export async function submitPo(id: string, actorId: string): Promise<PoView> {
  const access = await need(actorId, "po.manage", "Only Procurement prepares purchase orders.")
  const po = await load(id)
  const approvers = await holdersOf("po.approve")
  const notes = await prisma.$transaction(async (tx) => {
    await moveStage(tx, po.requisitionId, "po_submit", actorId, { audit: "SUBMIT" })
    await poStatusMove(tx, id, "DRAFT", "PENDING_APPROVAL")
    return [await emitNotification(tx, { userIds: approvers, kind: "PO_APPROVAL", title: `${po.poNo} needs your approval`, body: `${po.vendor.name}, ${formatBdt(po.total.toFixed(2))}`, link: `/purchase-orders/${id}`, entity: "PO", entityId: id })]
  })
  await sendAll(notes)
  return toView(await load(id), access)
}

export async function reopenQuotes(id: string, actorId: string, note: string): Promise<PoView> {
  const access = await need(actorId, "po.manage", "Only Procurement prepares purchase orders.")
  const reason = requireNote(note, "why the quotations need to change")
  const po = await load(id)
  await prisma.$transaction(async (tx) => {
    await moveStage(tx, po.requisitionId, "po_reopen_quotes", actorId, { note: reason, audit: "UPDATE" })
    await poStatusMove(tx, id, "DRAFT", "CANCELLED")
    await writeAudit(tx, { entity: "PO", entityId: id, action: "CANCEL", changedBy: actorId, note: reason })
  })
  return toView(await load(id), access)
}

/**
 * Approve moves the PO to APPROVED and the requisition to awaiting delivery in one
 * transaction; the email goes out after commit (D-31). A failed send leaves the PO
 * APPROVED with a FAILED dispatch, and Procurement sees "Send failed: retry".
 */
export async function decidePo(id: string, actorId: string, input: { approve: boolean; note?: string }): Promise<PoView & { sendStatus?: "SENT" | "FAILED" }> {
  const access = await need(actorId, "po.approve", "Only the IT Manager approves purchase orders.")
  const po = await load(id)
  if (!input.approve) {
    const reason = requireNote(input.note, "what Procurement should change")
    const buyers = await holdersOf("po.manage")
    const notes = await prisma.$transaction(async (tx) => {
      await moveStage(tx, po.requisitionId, "po_send_back", actorId, { note: reason, audit: "REJECT" })
      await poStatusMove(tx, id, "PENDING_APPROVAL", "DRAFT")
      return [await emitNotification(tx, { userIds: buyers, kind: "PO_SENT_BACK", title: `${po.poNo} was sent back`, body: reason, link: `/purchase-orders/${id}`, entity: "PO", entityId: id })]
    })
    await sendAll(notes)
    return toView(await load(id), access)
  }
  const store = await holdersOf("receiving.manage")
  const notes = await prisma.$transaction(async (tx) => {
    await moveStage(tx, po.requisitionId, "po_approve", actorId, { note: input.note?.trim() || null, audit: "APPROVE" })
    await poStatusMove(tx, id, "PENDING_APPROVAL", "APPROVED", { approvedBy: actorId, approvedAt: new Date() })
    await writeAudit(tx, { entity: "PO", entityId: id, action: "APPROVE", changedBy: actorId })
    return [await emitNotification(tx, { userIds: store, kind: "PO_AWAITING_DELIVERY", title: `${po.poNo}: delivery expected from ${po.vendor.name}`, link: link(po.requisitionId), entity: "PO", entityId: id })]
  })
  await sendAll(notes)
  const sent = await sendPo(id, actorId, "SEND")
  return { ...(await toView(await load(id), access)), sendStatus: sent.status }
}

export async function poForPdf(po: FullPo): Promise<PoForPdf> {
  const names = await namesOf([po.approvedBy])
  return {
    poNo: po.poNo,
    createdAt: po.createdAt.toISOString(),
    approvedAt: po.approvedAt?.toISOString() ?? null,
    approvedByName: po.approvedBy ? (names.get(po.approvedBy) ?? null) : null,
    requisitionRef: po.requisition.refNo,
    vendor: { name: po.vendor.name, code: po.vendor.code, email: po.vendor.email, address: po.vendor.address, contactPerson: po.vendor.contactPerson },
    lines: po.lines.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice.toFixed(2), lineTotal: l.lineTotal.toFixed(2) })),
    subtotal: po.subtotal.toFixed(2),
    otherCharges: po.otherCharges.toFixed(2),
    total: po.total.toFixed(2),
    deliveryAddress: po.deliveryAddress,
    terms: po.terms,
  }
}

export async function poPdf(id: string, viewerId: string): Promise<{ poNo: string; pdf: Buffer }> {
  const access = await getAccess(viewerId)
  if (!access.permissions.has("price.view")) throw new AppError(403, "You can't see purchase orders.")
  const po = await load(id)
  return { poNo: po.poNo, pdf: await renderPdf(renderLetterhead("Purchase Order", renderPoHtml(await poForPdf(po)))) }
}

/**
 * Emails the PO. The row is locked for the send, so two clicks can never send twice:
 * SEND needs status APPROVED, RESEND needs SENT and a note (D-24).
 */
export async function sendPo(id: string, actorId: string, kind: PoDispatchKind, note?: string): Promise<{ status: "SENT" | "FAILED" }> {
  const access = await getAccess(actorId)
  const p = access.permissions
  if (kind === "SEND" && !p.has("po.manage") && !p.has("po.approve")) throw new AppError(403, "You can't send purchase orders.")
  if (kind === "RESEND" && !p.has("po.manage")) throw new AppError(403, "Only Procurement resends purchase orders.")
  const reason = kind === "RESEND" ? requireNote(note, "why it is being sent again") : null
  const cc = (await prisma.user.findMany({ where: { id: { in: await holdersOf("po.manage") } }, select: { email: true } })).map((u) => u.email)

  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${id} FOR UPDATE`
      const po = await tx.purchaseOrder.findUnique({ where: { id }, include })
      if (!po) throw new AppError(404, "Purchase order not found")
      if (kind === "SEND" && po.status !== "APPROVED") throw new AppError(409, "This purchase order was already sent. Use Resend to send it again.")
      if (kind === "RESEND" && po.status !== "SENT") throw new AppError(409, "Only a sent purchase order can be resent.")
      const pdf = await renderPdf(renderLetterhead("Purchase Order", renderPoHtml(await poForPdf(po))))
      const subject = `Purchase Order ${po.poNo}: Rising Group`
      const text = `Dear ${po.vendor.contactPerson ?? po.vendor.name},\n\nPlease find attached Purchase Order ${po.poNo} (total ${formatBdt(po.total.toFixed(2))}). Please deliver to: ${po.deliveryAddress}.\n\nRising Group`
      const result = await sendMail({
        to: po.vendor.email, cc, kind: "PO", subject, text,
        html: `<p>Dear ${po.vendor.contactPerson ?? po.vendor.name},</p><p>Please find attached Purchase Order <strong>${po.poNo}</strong> (total ${formatBdt(po.total.toFixed(2))}).</p><p>Please deliver to: ${po.deliveryAddress}</p><p>Rising Group</p>`,
        attachments: [{ filename: `${po.poNo}.pdf`, content: pdf, contentType: "application/pdf" }],
        entity: "PO", entityId: id,
      })
      const ok = result.status !== "FAILED"
      const now = new Date()
      await tx.poDispatch.create({ data: { poId: id, to: po.vendor.email, cc, kind, status: result.status, emailDispatchId: result.dispatchId, sentBy: actorId, sentAt: now, note: reason } })
      if (ok) {
        await tx.purchaseOrder.update({ where: { id }, data: { status: "SENT", sentAt: po.sentAt ?? now, sentTo: po.vendor.email, sendCount: { increment: 1 } } })
      }
      await writeAudit(tx, { entity: "PO", entityId: id, action: kind === "SEND" ? "SEND" : "RESEND", changedBy: actorId, after: { status: result.status }, note: reason })
      return { status: ok ? ("SENT" as const) : ("FAILED" as const) }
    },
    { timeout: 30_000 }
  )
}

export function resendPo(id: string, actorId: string, note: string) {
  return sendPo(id, actorId, "RESEND", note)
}
