import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { nextNumber } from "../../core/ids"
import { isMediaConfigured, signedDeliveryUrl } from "../../core/media"
import { emitNotification, type NotificationInput } from "../../core/notify"
import { getAccess, holdersOf, type Access } from "../../core/permissions.service"
import { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { sendAll } from "../requisitions/requisition.service"
import { serializeReceipt, type ReceiptForView, type ReceiptView } from "./receiving.serialize"
import { liveUnitsByLine, recomputeStage } from "./receiving.stage"

export interface ReceiveInput {
  invoiceNo?: string | null
  /** YYYY-MM-DD */
  invoiceDate?: string | null
  invoiceTotal?: number | null
  invoice?: { publicId: string; fileName: string; bytes: number; format: string } | null
  ocr?: { rawText: string; extracted: Record<string, unknown>; durationMs?: number | null } | null
  note?: string | null
  units: { poLineId?: string; serialNumber?: string | null; brand?: string | null; model?: string | null }[]
}

const RECEIVABLE = ["SENT", "PARTIALLY_RECEIVED"] as const
export const serialKey = (s: string) => s.trim().toUpperCase()
const clean = (s: string | null | undefined) => s?.trim() || null

async function requireStore(actorId: string): Promise<Access> {
  const access = await getAccess(actorId)
  if (!access.permissions.has("receiving.manage")) throw new AppError(403, "Only the Store records deliveries.")
  return access
}

const RECEIPT_INCLUDE = {
  po: { select: { poNo: true, requisitionId: true, vendorName: true, vendor: { select: { name: true } }, requisition: { select: { refNo: true, category: { select: { name: true } } } } } },
  units: { include: { asset: { select: { id: true, assetTag: true } } } },
} satisfies Prisma.GoodsReceiptInclude

/** Who may open a receipt: the Store, QC, and anyone who sees every item. */
function mayViewReceipts(access: Access): boolean {
  const p = access.permissions
  return p.has("receiving.manage") || p.has("qc.inspect") || p.has("asset.view_all") || p.has("requisition.view_all")
}

export async function getReceipt(id: string, viewerId: string): Promise<ReceiptView> {
  const access = await getAccess(viewerId)
  const g = mayViewReceipts(access) ? await prisma.goodsReceipt.findUnique({ where: { id }, include: RECEIPT_INCLUDE }) : null
  if (!g) throw new AppError(404, "Delivery not found")
  const by = await prisma.user.findUnique({ where: { id: g.receivedBy }, select: { fullName: true } })
  return serializeReceipt(g as ReceiptForView, by?.fullName ?? "Unknown", access.permissions)
}

/** Serial checks before anything is written: present when required, unique in the delivery and in the store. */
async function checkSerials(units: ReceiveInput["units"], requiresSerial: boolean): Promise<void> {
  const seen = new Map<string, number>()
  units.forEach((u, i) => {
    const s = clean(u.serialNumber)
    if (!s) {
      if (requiresSerial) throw new AppError(400, `units.${i}.serialNumber: This item needs its serial number.`)
      return
    }
    const k = serialKey(s)
    if (seen.has(k)) throw new AppError(400, `units.${i}.serialNumber: Same serial as unit ${seen.get(k)! + 1}.`)
    seen.set(k, i)
  })
  if (seen.size === 0) return
  const keys = [...seen.keys()]
  const live = await prisma.receivedUnit.findMany({ where: { serialKey: { in: keys }, status: { not: "FAILED_RETURNED" } }, select: { serialKey: true } })
  const assets = await prisma.asset.findMany({ where: { OR: keys.map((k) => ({ serialNumber: { equals: k, mode: "insensitive" as const } })) }, select: { serialNumber: true } })
  const taken = new Set([...live.map((u) => u.serialKey!), ...assets.map((a) => serialKey(a.serialNumber!))])
  for (const [k, i] of seen) if (taken.has(k)) throw new AppError(400, `units.${i}.serialNumber: This serial is already in the store.`)
}

export async function receive(poId: string, actorId: string, input: ReceiveInput): Promise<ReceiptView> {
  await requireStore(actorId)
  if (input.units.length === 0) throw new AppError(400, "units: Add at least one unit.")
  const po = await prisma.purchaseOrder.findUnique({ where: { id: poId }, include: { lines: true } })
  if (!po) throw new AppError(404, "Purchase order not found")
  const category = await prisma.assetCategory.findUniqueOrThrow({ where: { id: po.lines[0]!.categoryId } })
  await checkSerials(input.units, category.requiresSerial)
  if (input.invoice) {
    if (!input.invoice.publicId.startsWith(`rg-assets/invoice/${poId}/${actorId}/`)) throw new AppError(400, "invoice.publicId: This file was not uploaded for this delivery.")
  } else if (isMediaConfigured()) {
    throw new AppError(400, "invoice: Add a photo of the invoice.")
  }
  const lineFor = (u: ReceiveInput["units"][number], i: number) => {
    if (u.poLineId) {
      if (!po.lines.some((l) => l.id === u.poLineId)) throw new AppError(400, `units.${i}.poLineId: Not a line on this PO.`)
      return u.poLineId
    }
    if (po.lines.length !== 1) throw new AppError(400, `units.${i}.poLineId: Say which PO line this unit is for.`)
    return po.lines[0]!.id
  }
  const lineIds = input.units.map(lineFor)

  let notes: NotificationInput[] = []
  const receiptId = await prisma.$transaction(async (tx) => {
    // The PO lock serialises two Store phones receiving the same PO.
    await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${poId} FOR UPDATE`
    const locked = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId } })
    if (!(RECEIVABLE as readonly string[]).includes(locked.status)) throw new AppError(409, "This PO is not waiting for a delivery.")
    const live = await liveUnitsByLine(tx, poId)
    for (const line of po.lines) {
      const incoming = lineIds.filter((id) => id === line.id).length
      const outstanding = line.quantity - (live.get(line.id) ?? 0)
      if (incoming > outstanding) throw new AppError(409, outstanding === 0 ? "Everything on this PO has already been received." : `Only ${outstanding} still to come on this PO.`)
    }
    const ocr = input.ocr
      ? await tx.ocrResult.create({ data: { provider: "tesseract.js", model: "eng", status: "DONE", raw: { text: input.ocr.rawText.slice(0, 20000) }, extracted: input.ocr.extracted as Prisma.InputJsonValue, durationMs: input.ocr.durationMs ?? null } })
      : null
    const grnNo = await nextNumber(tx, "GRN")
    const g = await tx.goodsReceipt.create({
      data: {
        grnNo, poId, receivedBy: actorId, invoiceNo: clean(input.invoiceNo), note: clean(input.note),
        invoiceDate: input.invoiceDate ? new Date(`${input.invoiceDate}T00:00:00+06:00`) : null,
        invoiceTotal: input.invoiceTotal == null ? null : new Prisma.Decimal(input.invoiceTotal).toDecimalPlaces(2),
        ocrResultId: ocr?.id ?? null,
      },
    })
    if (input.invoice) {
      const a = await tx.attachment.create({ data: { ownerType: "RECEIPT", ownerId: g.id, kind: "INVOICE", publicId: input.invoice.publicId, fileName: input.invoice.fileName, bytes: input.invoice.bytes, format: input.invoice.format, uploadedBy: actorId } })
      await tx.goodsReceipt.update({ where: { id: g.id }, data: { invoiceAttachmentId: a.id } })
      if (ocr) await tx.ocrResult.update({ where: { id: ocr.id }, data: { attachmentId: a.id } })
    }
    for (const [i, u] of input.units.entries()) {
      const s = clean(u.serialNumber)
      await tx.receivedUnit.create({ data: { receiptId: g.id, poLineId: lineIds[i]!, serialNumber: s, serialKey: s ? serialKey(s) : null, brand: clean(u.brand), model: clean(u.model), createdAt: new Date(Date.now() + i) } })
    }
    const total = po.lines.reduce((n, l) => n + l.quantity, 0)
    const liveAfter = [...(await liveUnitsByLine(tx, poId)).values()].reduce((a, b) => a + b, 0)
    await tx.purchaseOrder.update({ where: { id: poId }, data: { status: liveAfter >= total ? "RECEIVED" : "PARTIALLY_RECEIVED" } })
    await writeAudit(tx, { entity: "RECEIPT", entityId: g.id, action: "RECEIVE", changedBy: actorId, after: { grnNo, poId, units: input.units.length } })
    await recomputeStage(tx, po.requisitionId, actorId)
    const req = await tx.requisition.findUniqueOrThrow({ where: { id: po.requisitionId }, select: { refNo: true } })
    notes = [await emitNotification(tx, {
      userIds: await holdersOf("qc.inspect", { excludeUserId: actorId }),
      kind: "QC_WAITING", title: `${input.units.length} unit${input.units.length === 1 ? "" : "s"} waiting for QC (${req.refNo ?? grnNo})`,
      link: "/qc", entity: "RECEIPT", entityId: g.id,
    })]
    return g.id
  }).catch((err: unknown) => {
    // The partial unique index is the last word on a serial racing in from another phone.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new AppError(400, "units.serialNumber: One of these serials was just recorded on another delivery.")
    throw err
  })
  await sendAll(notes)
  return getReceipt(receiptId, actorId)
}

export interface AwaitingDeliveryRow {
  poId: string
  poNo: string
  requisitionId: string
  requisitionRef: string | null
  itemName: string
  description: string
  quantity: number
  outstanding: number
  sentAt: string | null
  status: string
  vendorName?: string
}

export async function listAwaitingDelivery(viewerId: string): Promise<AwaitingDeliveryRow[]> {
  const access = await requireStore(viewerId)
  const pos = await prisma.purchaseOrder.findMany({
    where: { status: { in: [...RECEIVABLE] } },
    include: { lines: true, vendor: { select: { name: true } }, requisition: { select: { refNo: true, category: { select: { name: true } } } } },
    orderBy: { sentAt: "asc" },
  })
  const rows: AwaitingDeliveryRow[] = []
  for (const po of pos) {
    const live = await liveUnitsByLine(prisma, po.id)
    const quantity = po.lines.reduce((n, l) => n + l.quantity, 0)
    const row: AwaitingDeliveryRow = {
      poId: po.id, poNo: po.poNo, requisitionId: po.requisitionId, requisitionRef: po.requisition.refNo, itemName: po.requisition.category.name,
      description: po.lines.map((l) => l.description).join("; "), quantity, outstanding: quantity - [...live.values()].reduce((a, b) => a + b, 0),
      sentAt: po.sentAt?.toISOString() ?? null, status: po.status,
    }
    if (access.permissions.has("vendor.view")) row.vendorName = po.vendorName ?? po.vendor.name
    rows.push(row)
  }
  return rows
}

export interface ReceiveFormView extends AwaitingDeliveryRow {
  requiresSerial: boolean
  mediaConfigured: boolean
  lines: { id: string; description: string; quantity: number; outstanding: number; unitPrice?: string }[]
  receipts: { id: string; grnNo: string; receivedAt: string; units: number }[]
  total?: string
}

/** Everything the receive form needs; amounts only with price.view. */
export async function receiveForm(poId: string, viewerId: string): Promise<ReceiveFormView> {
  const access = await requireStore(viewerId)
  const po = await prisma.purchaseOrder.findUnique({
    where: { id: poId },
    include: { lines: true, vendor: { select: { name: true } }, requisition: { select: { refNo: true, category: { select: { name: true, requiresSerial: true } } } }, receipts: { include: { _count: { select: { units: true } } }, orderBy: { receivedAt: "asc" } } },
  })
  if (!po || ["DRAFT", "PENDING_APPROVAL"].includes(po.status)) throw new AppError(404, "Purchase order not found")
  const live = await liveUnitsByLine(prisma, po.id)
  const price = access.permissions.has("price.view")
  const quantity = po.lines.reduce((n, l) => n + l.quantity, 0)
  const view: ReceiveFormView = {
    poId: po.id, poNo: po.poNo, requisitionId: po.requisitionId, requisitionRef: po.requisition.refNo, itemName: po.requisition.category.name,
    description: po.lines.map((l) => l.description).join("; "), quantity, outstanding: quantity - [...live.values()].reduce((a, b) => a + b, 0),
    sentAt: po.sentAt?.toISOString() ?? null, status: po.status, requiresSerial: po.requisition.category.requiresSerial, mediaConfigured: isMediaConfigured(),
    lines: po.lines.map((l) => ({ id: l.id, description: l.description, quantity: l.quantity, outstanding: l.quantity - (live.get(l.id) ?? 0), ...(price ? { unitPrice: l.unitPrice.toFixed(2) } : {}) })),
    receipts: po.receipts.map((r) => ({ id: r.id, grnNo: r.grnNo, receivedAt: r.receivedAt.toISOString(), units: r._count.units })),
  }
  if (price) view.total = po.total.toFixed(2)
  if (access.permissions.has("vendor.view")) view.vendorName = po.vendorName ?? po.vendor.name
  return view
}

/** The invoice photo: Store or price.view (D-21). */
export async function receiptInvoiceUrl(id: string, viewerId: string): Promise<{ url: string; expiresAt: string }> {
  const access = await getAccess(viewerId)
  const g = await prisma.goodsReceipt.findUnique({ where: { id } })
  if (!g?.invoiceAttachmentId || !(access.permissions.has("receiving.manage") || access.permissions.has("price.view"))) throw new AppError(404, "No invoice file for this delivery")
  const a = await prisma.attachment.findUniqueOrThrow({ where: { id: g.invoiceAttachmentId } })
  return signedDeliveryUrl(a.publicId, a.format, a.format === "pdf" ? "raw" : "image")
}
