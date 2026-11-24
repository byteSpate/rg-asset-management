import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { sendMail } from "../../core/mailer"
import { emitNotification } from "../../core/notify"
import { escapeHtml, renderLetterhead, renderPdf } from "../../core/pdf"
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
  /** An email may have gone out but was never recorded: check with the vendor before sending again. */
  sendUnknown: boolean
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

/** The vendor as sent: the approval snapshot when there is one, else the live vendor row (draft). */
function vendorOf(po: FullPo) {
  if (po.vendorName) {
    return { id: po.vendor.id, code: po.vendor.code, name: po.vendorName, email: po.vendorEmail ?? po.vendor.email, address: po.vendorAddress, contactPerson: po.vendorContact }
  }
  return { id: po.vendor.id, code: po.vendor.code, name: po.vendor.name, email: po.vendor.email, address: po.vendor.address, contactPerson: po.vendor.contactPerson }
}

const CLAIM_MS = 10 * 60_000

/** An email for this PO that may have reached the vendor but has no PoDispatch record. */
async function hasUnrecordedSend(db: Pick<Prisma.TransactionClient, "emailDispatch" | "poDispatch">, poId: string): Promise<boolean> {
  const mails = await db.emailDispatch.findMany({ where: { entity: "PO", entityId: poId, kind: "PO", status: { in: ["SENT", "PENDING", "LOGGED"] } }, select: { id: true } })
  if (mails.length === 0) return false
  const recorded = await db.poDispatch.count({ where: { poId, emailDispatchId: { in: mails.map((m) => m.id) } } })
  return recorded < mails.length
}

async function toView(po: FullPo, access: Access): Promise<PoView> {
  const names = await namesOf([po.approvedBy, ...po.dispatches.map((d) => d.sentBy)])
  const p = access.permissions
  const sendUnknown = po.status === "APPROVED" && (await hasUnrecordedSend(prisma, po.id))
  const claimActive = !!po.sendClaimedAt && Date.now() - po.sendClaimedAt.getTime() < CLAIM_MS
  return {
    id: po.id,
    poNo: po.poNo,
    status: po.status,
    requisition: { id: po.requisition.id, refNo: po.requisition.refNo, stage: po.requisition.stage },
    vendor: vendorOf(po),
    lines: po.lines.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice.toFixed(2), lineTotal: l.lineTotal.toFixed(2) })),
    subtotal: po.subtotal.toFixed(2),
    otherCharges: po.otherCharges.toFixed(2),
    total: po.total.toFixed(2),
    deliveryAddress: po.deliveryAddress,
    terms: po.terms,
    createdAt: po.createdAt.toISOString(),
    approvedAt: po.approvedAt?.toISOString() ?? null,
    approvedByName: po.approvedByName ?? (po.approvedBy ? (names.get(po.approvedBy) ?? null) : null),
    sentAt: po.sentAt?.toISOString() ?? null,
    sentTo: po.sentTo,
    sendCount: po.sendCount,
    sendUnknown,
    dispatches: po.dispatches.map((d) => ({ kind: d.kind, to: d.to, cc: d.cc, status: d.status, sentAt: d.sentAt.toISOString(), sentByName: names.get(d.sentBy) ?? null, note: d.note })),
    can: {
      edit: po.status === "DRAFT" && p.has("po.manage"),
      submit: po.status === "DRAFT" && p.has("po.manage"),
      decide: po.status === "PENDING_APPROVAL" && p.has("po.approve"),
      retrySend: po.status === "APPROVED" && !sendUnknown && !claimActive && (p.has("po.manage") || p.has("po.approve")),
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
    return [await emitNotification(tx, { userIds: approvers, kind: "PO_APPROVAL", title: `${po.poNo} needs your approval`, body: `For ${po.requisition.refNo ?? "a requisition"}`, link: `/purchase-orders/${id}`, entity: "PO", entityId: id })]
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
export async function decidePo(id: string, actorId: string, input: { approve: boolean; note?: string }): Promise<PoView & { sendStatus?: "SENT" | "LOGGED" | "FAILED" }> {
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
    const approver = await tx.user.findUnique({ where: { id: actorId }, select: { fullName: true } })
    const v = await tx.vendor.findUniqueOrThrow({ where: { id: po.vendorId } })
    // Freeze who it goes to and who approved it, with the money (Important 5).
    await poStatusMove(tx, id, "PENDING_APPROVAL", "APPROVED", {
      approvedBy: actorId, approvedAt: new Date(), approvedByName: approver?.fullName ?? null,
      vendorName: v.name, vendorEmail: v.email, vendorAddress: v.address, vendorContact: v.contactPerson,
    })
    await writeAudit(tx, { entity: "PO", entityId: id, action: "APPROVE", changedBy: actorId })
    return [await emitNotification(tx, { userIds: store, kind: "PO_AWAITING_DELIVERY", title: `${po.poNo}: delivery expected`, link: link(po.requisitionId), entity: "PO", entityId: id })]
  })
  await sendAll(notes)
  // The approval is committed; a send problem must never read as "approval failed" (Important 2).
  let sendStatus: "SENT" | "LOGGED" | "FAILED" = "FAILED"
  try {
    sendStatus = (await sendPo(id, actorId, "SEND")).status
  } catch (err) {
    console.error(`[po] send after approval failed for ${po.poNo}`, err)
  }
  return { ...(await toView(await load(id), access)), sendStatus }
}

export async function poForPdf(po: FullPo): Promise<PoForPdf> {
  const names = await namesOf([po.approvedBy])
  return {
    poNo: po.poNo,
    createdAt: po.createdAt.toISOString(),
    approvedAt: po.approvedAt?.toISOString() ?? null,
    approvedByName: po.approvedByName ?? (po.approvedBy ? (names.get(po.approvedBy) ?? null) : null),
    requisitionRef: po.requisition.refNo,
    vendor: (({ name, code, email, address, contactPerson }) => ({ name, code, email, address, contactPerson }))(vendorOf(po)),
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
 * Emails the PO as claim → send → record (P2 review, Critical 1). No transaction or row
 * lock is held while Chromium renders or SMTP talks, so a slow send can't time out a
 * transaction after the vendor already has the email. A live claim blocks a second send;
 * an email with no PoDispatch record ("status unknown") blocks a plain retry.
 * SEND needs status APPROVED; RESEND needs SENT and a note (D-24).
 */
export async function sendPo(id: string, actorId: string, kind: PoDispatchKind, note?: string): Promise<{ status: "SENT" | "LOGGED" | "FAILED" }> {
  const access = await getAccess(actorId)
  const p = access.permissions
  if (kind === "SEND" && !p.has("po.manage") && !p.has("po.approve")) throw new AppError(403, "You can't send purchase orders.")
  if (kind === "RESEND" && !p.has("po.manage")) throw new AppError(403, "Only Procurement resends purchase orders.")
  const reason = kind === "RESEND" ? requireNote(note, "why it is being sent again") : null
  const cc = (await prisma.user.findMany({ where: { id: { in: await holdersOf("po.manage") } }, select: { email: true } })).map((u) => u.email)

  // 1. Claim (short transaction).
  const po = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${id} FOR UPDATE`
    const row = await tx.purchaseOrder.findUnique({ where: { id }, include })
    if (!row) throw new AppError(404, "Purchase order not found")
    if (kind === "SEND" && row.status !== "APPROVED") throw new AppError(409, "This purchase order was already sent. Use Resend to send it again.")
    if (kind === "RESEND" && row.status !== "SENT") throw new AppError(409, "Only a sent purchase order can be resent.")
    if (row.sendClaimedAt && Date.now() - row.sendClaimedAt.getTime() < CLAIM_MS) throw new AppError(409, "This purchase order is being sent right now. Refresh in a minute.")
    if (kind === "SEND" && (await hasUnrecordedSend(tx, id))) {
      throw new AppError(409, "Send status unknown: an email may already have reached the vendor. Check with the vendor; if they don't have it, use Resend.")
    }
    await tx.purchaseOrder.update({ where: { id }, data: { sendClaimedAt: new Date() } })
    return row
  })

  const vendor = vendorOf(po)
  const record = async (status: string, emailDispatchId: string | null, failNote: string | null) =>
    prisma.$transaction(async (tx) => {
      const now = new Date()
      await tx.poDispatch.create({ data: { poId: id, to: vendor.email, cc, kind, status, emailDispatchId, sentBy: actorId, sentAt: now, note: reason ?? failNote } })
      const ok = status !== "FAILED"
      await tx.purchaseOrder.update({
        where: { id },
        data: { sendClaimedAt: null, ...(ok ? { status: "SENT", sentAt: po.sentAt ?? now, sentTo: vendor.email, sendCount: { increment: 1 } } : {}) },
      })
      await writeAudit(tx, { entity: "PO", entityId: id, action: kind === "SEND" ? "SEND" : "RESEND", changedBy: actorId, after: { status }, note: reason ?? failNote })
    })

  // 2. Render and send, outside any transaction.
  let pdf: Buffer
  try {
    pdf = await renderPdf(renderLetterhead("Purchase Order", renderPoHtml(await poForPdf(po))))
  } catch (err) {
    console.error(`[po] PDF for ${po.poNo} failed`, err)
    await record("FAILED", null, "The PDF could not be made")
    return { status: "FAILED" }
  }
  const greeting = escapeHtml(vendor.contactPerson ?? vendor.name)
  const total = formatBdt(po.total.toFixed(2))
  const result = await sendMail({
    to: vendor.email, cc, kind: "PO", subject: `Purchase Order ${po.poNo}: Rising Group`,
    text: `Dear ${vendor.contactPerson ?? vendor.name},\n\nPlease find attached Purchase Order ${po.poNo} (total ${total}). Please deliver to: ${po.deliveryAddress}.\n\nRising Group`,
    html: `<p>Dear ${greeting},</p><p>Please find attached Purchase Order <strong>${escapeHtml(po.poNo)}</strong> (total ${total}).</p><p>Please deliver to: ${escapeHtml(po.deliveryAddress)}</p><p>Rising Group</p>`,
    attachments: [{ filename: `${po.poNo}.pdf`, content: pdf, contentType: "application/pdf" }],
    entity: "PO", entityId: id,
  })

  // 3. Record (short transaction). If this fails the claim stays and the email shows as unrecorded.
  await record(result.status, result.dispatchId, null)
  return { status: result.status }
}

export function resendPo(id: string, actorId: string, note: string) {
  return sendPo(id, actorId, "RESEND", note)
}
