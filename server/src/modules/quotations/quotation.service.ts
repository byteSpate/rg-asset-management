import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { signedDeliveryUrl } from "../../core/media"
import { emitNotification } from "../../core/notify"
import { getAccess, holdersOf } from "../../core/permissions.service"
import { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { createPoFromQuotation } from "../purchaseOrders/po.create"
import { viewLevel } from "../requisitions/requisition.access"
import { link, moveStage, requireNote, sendAll } from "../requisitions/requisition.service"
import { cheapestId, serializeQuotation, type QuotationView } from "./quotation.serialize"

export interface QuotationInput {
  vendorId: string
  unitPrice: number
  quantity: number
  otherCharges?: number
  deliveryDays?: number | null
  warrantyMonths?: number | null
  /** YYYY-MM-DD */
  validUntil?: string | null
  notes?: string | null
}

const D = (n: number) => new Prisma.Decimal(n).toDecimalPlaces(2)
const dateOrNull = (v: string | null | undefined) => (v ? new Date(`${v}T00:00:00+06:00`) : null)

async function requireManager(actorId: string) {
  const access = await getAccess(actorId)
  if (!access.permissions.has("quotation.manage")) throw new AppError(403, "Only Procurement records quotations.")
  return access
}

/** Locks the requisition and checks it is still collecting quotations. */
async function lockAtQuotation(tx: Prisma.TransactionClient, requisitionId: string) {
  await tx.$queryRaw`SELECT id FROM "Requisition" WHERE id = ${requisitionId} FOR UPDATE`
  const req = await tx.requisition.findUnique({ where: { id: requisitionId } })
  if (!req) throw new AppError(404, "Requisition not found")
  if (req.stage !== "QUOTATION") throw new AppError(409, "This requisition is not collecting quotations right now.")
  return req
}

async function checkInput(input: QuotationInput, requiredQuantity: number) {
  const vendor = await prisma.vendor.findUnique({ where: { id: input.vendorId } })
  if (!vendor || !vendor.isActive) throw new AppError(400, "vendorId: Pick an active vendor from the list.")
  if (input.quantity !== requiredQuantity) throw new AppError(400, `quantity: The requisition asks for ${requiredQuantity}.`)
  if (!(input.unitPrice > 0)) throw new AppError(400, "unitPrice: Write a price above zero.")
  if ((input.otherCharges ?? 0) < 0) throw new AppError(400, "otherCharges: Can't be below zero.")
}

async function viewFor(id: string, actorId: string): Promise<QuotationView> {
  const q = await prisma.quotation.findUniqueOrThrow({ where: { id }, include: { vendor: { select: { id: true, code: true, name: true } } } })
  return serializeQuotation(q, (await getAccess(actorId)).permissions)
}

export async function addQuotation(requisitionId: string, actorId: string, input: QuotationInput): Promise<QuotationView> {
  await requireManager(actorId)
  const req = await prisma.requisition.findUnique({ where: { id: requisitionId } })
  if (!req) throw new AppError(404, "Requisition not found")
  await checkInput(input, req.quantity)
  const unit = D(input.unitPrice)
  const other = D(input.otherCharges ?? 0)
  const q = await prisma.$transaction(async (tx) => {
    await lockAtQuotation(tx, requisitionId)
    const created = await tx.quotation.create({
      data: {
        requisitionId, vendorId: input.vendorId, unitPrice: unit, quantity: input.quantity, otherCharges: other,
        totalPrice: unit.mul(input.quantity).add(other), deliveryDays: input.deliveryDays ?? null, warrantyMonths: input.warrantyMonths ?? null,
        validUntil: dateOrNull(input.validUntil), notes: input.notes?.trim() || null, createdBy: actorId,
      },
    })
    await writeAudit(tx, { entity: "QUOTATION", entityId: created.id, action: "CREATE", changedBy: actorId, after: { requisitionId, vendorId: input.vendorId } })
    return created
  })
  return viewFor(q.id, actorId)
}

export async function updateQuotation(id: string, actorId: string, patch: Partial<QuotationInput>): Promise<QuotationView> {
  await requireManager(actorId)
  const existing = await prisma.quotation.findUnique({ where: { id }, include: { requisition: true } })
  if (!existing) throw new AppError(404, "Quotation not found")
  if (existing.isSelected) throw new AppError(409, "This quotation is chosen. Choose another one first if it needs changing.")
  const merged: QuotationInput = {
    vendorId: patch.vendorId ?? existing.vendorId,
    unitPrice: patch.unitPrice ?? existing.unitPrice.toNumber(),
    quantity: patch.quantity ?? existing.quantity,
    otherCharges: patch.otherCharges ?? existing.otherCharges.toNumber(),
  }
  await checkInput(merged, existing.requisition.quantity)
  await prisma.$transaction(async (tx) => {
    await lockAtQuotation(tx, existing.requisitionId)
    const unit = D(merged.unitPrice)
    const other = D(merged.otherCharges ?? 0)
    await tx.quotation.update({
      where: { id },
      data: {
        vendorId: merged.vendorId, unitPrice: unit, quantity: merged.quantity, otherCharges: other, totalPrice: unit.mul(merged.quantity).add(other),
        ...(patch.deliveryDays !== undefined ? { deliveryDays: patch.deliveryDays } : {}),
        ...(patch.warrantyMonths !== undefined ? { warrantyMonths: patch.warrantyMonths } : {}),
        ...(patch.validUntil !== undefined ? { validUntil: dateOrNull(patch.validUntil) } : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes?.trim() || null } : {}),
      },
    })
    await writeAudit(tx, { entity: "QUOTATION", entityId: id, action: "UPDATE", changedBy: actorId })
  })
  return viewFor(id, actorId)
}

export async function selectQuotation(id: string, actorId: string, note: string): Promise<QuotationView> {
  await requireManager(actorId)
  const reason = requireNote(note, "why this quotation is the best")
  const q = await prisma.quotation.findUnique({ where: { id } })
  if (!q) throw new AppError(404, "Quotation not found")
  await prisma.$transaction(async (tx) => {
    await lockAtQuotation(tx, q.requisitionId)
    await tx.quotation.updateMany({ where: { requisitionId: q.requisitionId, isSelected: true }, data: { isSelected: false } })
    await tx.quotation.update({ where: { id }, data: { isSelected: true, selectionNote: reason } })
    await writeAudit(tx, { entity: "QUOTATION", entityId: id, action: "SELECT", changedBy: actorId, note: reason })
  })
  return viewFor(id, actorId)
}

export async function submitSelection(requisitionId: string, actorId: string): Promise<void> {
  await requireManager(actorId)
  const approvers = await holdersOf("quotation.approve")
  const notes = await prisma.$transaction(async (tx) => {
    const { after } = await moveStage(tx, requisitionId, "submit_selection", actorId, {
      audit: "SUBMIT",
      guard: () => undefined,
    })
    const [count, selected] = await Promise.all([
      tx.quotation.count({ where: { requisitionId } }),
      tx.quotation.count({ where: { requisitionId, isSelected: true } }),
    ])
    if (count === 0 || selected !== 1) throw new AppError(409, "Record at least one quotation and choose the best one first.")
    return [await emitNotification(tx, { userIds: approvers, kind: "QUOTE_APPROVAL", title: `${after.refNo}: a quotation needs your approval`, link: link(requisitionId), entity: "REQUISITION", entityId: requisitionId })]
  })
  await sendAll(notes)
}

export async function decideQuotation(requisitionId: string, actorId: string, input: { approve: boolean; note?: string }): Promise<void> {
  const access = await getAccess(actorId)
  if (!access.permissions.has("quotation.approve")) throw new AppError(403, "Only the IT Manager approves the chosen quotation.")
  const note = input.approve ? input.note?.trim() || null : requireNote(input.note, "what Procurement should change")
  const buyers = await holdersOf("po.manage")
  const managers = await holdersOf("quotation.manage")
  const notes = await prisma.$transaction(async (tx) => {
    const { after } = await moveStage(tx, requisitionId, input.approve ? "quote_approve" : "quote_send_back", actorId, {
      note, audit: input.approve ? "APPROVE" : "REJECT",
    })
    if (!input.approve) {
      return [await emitNotification(tx, { userIds: managers, kind: "QUOTE_SENT_BACK", title: `${after.refNo}: quotation sent back`, body: note ?? undefined, link: link(requisitionId), entity: "REQUISITION", entityId: requisitionId })]
    }
    const chosen = await tx.quotation.findFirst({ where: { requisitionId, isSelected: true } })
    if (!chosen) throw new AppError(409, "No quotation is chosen for this requisition.")
    const po = await createPoFromQuotation(tx, after, chosen, actorId)
    return [await emitNotification(tx, { userIds: buyers, kind: "PO_DRAFT", title: `${po.poNo} is ready to prepare`, body: `For ${after.refNo}`, link: `/purchase-orders/${po.id}`, entity: "PO", entityId: po.id })]
  })
  await sendAll(notes)
}

export async function listQuotations(requisitionId: string, viewerId: string): Promise<{ quotations: QuotationView[]; cheapestId: string | null }> {
  const req = await prisma.requisition.findUnique({ where: { id: requisitionId } })
  if (!req) throw new AppError(404, "Requisition not found")
  const access = await getAccess(viewerId)
  if (viewLevel(req, { id: viewerId, departmentId: access.departmentId, permissions: access.permissions }) !== "full") throw new AppError(404, "Requisition not found")
  const rows = await prisma.quotation.findMany({ where: { requisitionId }, include: { vendor: { select: { id: true, code: true, name: true } } }, orderBy: { createdAt: "asc" } })
  return {
    quotations: rows.map((q) => serializeQuotation(q, access.permissions)),
    cheapestId: access.permissions.has("price.view") ? cheapestId(rows) : null,
  }
}

/** Records a scanned quotation uploaded straight to Cloudinary; the public id must sit in this quote's signed folder. */
export async function attachQuotationFile(id: string, actorId: string, file: { publicId: string; fileName: string; bytes: number; format: string }): Promise<QuotationView> {
  await requireManager(actorId)
  const q = await prisma.quotation.findUnique({ where: { id } })
  if (!q) throw new AppError(404, "Quotation not found")
  if (!file.publicId.startsWith(`rg-assets/quotation/${id}/${actorId}/`)) throw new AppError(400, "publicId: This file was not uploaded for this quotation.")
  await prisma.$transaction(async (tx) => {
    const a = await tx.attachment.create({ data: { ownerType: "QUOTATION", ownerId: id, kind: "QUOTATION", publicId: file.publicId, fileName: file.fileName, bytes: file.bytes, format: file.format, uploadedBy: actorId } })
    await tx.quotation.update({ where: { id }, data: { attachmentId: a.id } })
  })
  return viewFor(id, actorId)
}

export async function quotationFileUrl(id: string, viewerId: string): Promise<{ url: string; expiresAt: string }> {
  const q = await prisma.quotation.findUnique({ where: { id }, include: { requisition: true } })
  if (!q || !q.attachmentId) throw new AppError(404, "No file for this quotation")
  const access = await getAccess(viewerId)
  if (!access.permissions.has("price.view") || viewLevel(q.requisition, { id: viewerId, departmentId: access.departmentId, permissions: access.permissions }) !== "full") {
    throw new AppError(404, "No file for this quotation")
  }
  const a = await prisma.attachment.findUniqueOrThrow({ where: { id: q.attachmentId } })
  return signedDeliveryUrl(a.publicId, a.format, "image")
}
