import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { nextNumber } from "../../core/ids"
import { emitNotification, type NotificationInput } from "../../core/notify"
import { getAccess, holdersOf } from "../../core/permissions.service"
import { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { serializeAsset, type AssetView } from "../assets/asset.serialize"
import { addMonthsDhaka } from "../assets/asset.tag"
import { liveUnitsByLine, recomputeStage } from "../receiving/receiving.stage"
import { requireNote, sendAll } from "../requisitions/requisition.service"

export interface InspectInput {
  checklist: { item: string; ok: boolean; note?: string | null }[]
  result: "PASS" | "FAIL"
  note?: string | null
}

export interface UnitDetail {
  id: string
  status: "AWAITING_QC" | "PASSED" | "FAILED_RETURNED"
  serialNumber: string | null
  brand: string | null
  model: string | null
  grnNo: string
  receiptId: string
  receivedAt: string
  itemName: string
  requisitionRef: string | null
  description: string
  /** The category's checklist (D-25); the inspection must answer exactly these. */
  checklist: string[]
  inspections: { id: string; result: "PASS" | "FAIL"; note: string | null; inspectedAt: string; inspectorName: string; checklist: InspectInput["checklist"] }[]
  asset: AssetView | null
}

const UNIT_INCLUDE = {
  receipt: { select: { id: true, grnNo: true, receivedAt: true, po: { select: { requisition: { select: { refNo: true, category: { select: { name: true, qcChecklist: true } } } } } } } },
  poLine: { select: { description: true } },
  inspections: { orderBy: { inspectedAt: "asc" } },
  asset: { include: { category: { select: { id: true, name: true, code: true } }, vendor: { select: { id: true, name: true } }, reservedFor: { select: { id: true, refNo: true } } } },
} satisfies Prisma.ReceivedUnitInclude

const checklistOf = (json: unknown): string[] => (Array.isArray(json) ? json.filter((x): x is string => typeof x === "string") : [])

async function requireQc(actorId: string) {
  const access = await getAccess(actorId)
  if (!access.permissions.has("qc.inspect")) throw new AppError(403, "Only QC inspects delivered items.")
  return access
}

export async function getUnit(id: string, viewerId: string): Promise<UnitDetail> {
  const access = await getAccess(viewerId)
  const p = access.permissions
  if (!(p.has("qc.inspect") || p.has("receiving.manage") || p.has("asset.view_all"))) throw new AppError(404, "Unit not found")
  const u = await prisma.receivedUnit.findUnique({ where: { id }, include: UNIT_INCLUDE })
  if (!u) throw new AppError(404, "Unit not found")
  const names = new Map((await prisma.user.findMany({ where: { id: { in: u.inspections.map((i) => i.inspectorId) } }, select: { id: true, fullName: true } })).map((x) => [x.id, x.fullName]))
  const req = u.receipt.po.requisition
  return {
    id: u.id, status: u.status, serialNumber: u.serialNumber, brand: u.brand, model: u.model, grnNo: u.receipt.grnNo, receiptId: u.receipt.id,
    receivedAt: u.receipt.receivedAt.toISOString(), itemName: req.category.name, requisitionRef: req.refNo, description: u.poLine.description,
    checklist: checklistOf(req.category.qcChecklist),
    inspections: u.inspections.map((i) => ({ id: i.id, result: i.result, note: i.note, inspectedAt: i.inspectedAt.toISOString(), inspectorName: names.get(i.inspectorId) ?? "Unknown", checklist: i.checklist as InspectInput["checklist"] })),
    asset: u.asset ? serializeAsset(u.asset, p) : null,
  }
}

export function checkAnswers(input: InspectInput, items: string[]): { checklist: InspectInput["checklist"]; note: string | null } {
  const given = input.checklist.map((c) => c.item)
  const missing = items.filter((i) => !given.includes(i))
  const extra = given.filter((g) => !items.includes(g))
  if (missing.length || extra.length || new Set(given).size !== given.length) {
    throw new AppError(400, `checklist: Answer exactly the checklist for this item${missing.length ? ` (missing: ${missing.join(", ")})` : ""}. Refresh if it changed.`)
  }
  if (input.result === "PASS" && input.checklist.some((c) => !c.ok)) throw new AppError(400, "result: Every check must be OK to pass. Fail it instead, with a note.")
  const note = input.result === "FAIL" ? requireNote(input.note ?? undefined, "what is wrong with it") : input.note?.trim() || null
  return { checklist: items.map((i) => { const c = input.checklist.find((x) => x.item === i)!; return { item: i, ok: c.ok, ...(c.note?.trim() ? { note: c.note.trim() } : {}) } }), note }
}

export async function inspect(unitId: string, actorId: string, input: InspectInput): Promise<{ unit: UnitDetail; asset: AssetView | null }> {
  const access = await requireQc(actorId)
  const pre = await prisma.receivedUnit.findUnique({ where: { id: unitId }, include: UNIT_INCLUDE })
  if (!pre) throw new AppError(404, "Unit not found")
  const answers = checkAnswers(input, checklistOf(pre.receipt.po.requisition.category.qcChecklist))

  let notes: NotificationInput[] = []
  const assetId = await prisma.$transaction(async (tx) => {
    // The unit lock makes "inspected once" hold against a second QC officer.
    await tx.$queryRaw`SELECT id FROM "ReceivedUnit" WHERE id = ${unitId} FOR UPDATE`
    const unit = await tx.receivedUnit.findUniqueOrThrow({ where: { id: unitId }, include: { receipt: { include: { po: { include: { quotation: true, requisition: { include: { category: true } } } } } } } })
    if (unit.status !== "AWAITING_QC") throw new AppError(409, "This unit has already been checked. Refresh to see the result.")
    const po = unit.receipt.po
    const req = po.requisition
    // Reserve only while the requisition is still waiting for this delivery; a cancelled one's goods go to stock (P3 review I-2).
    const live = ["AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER"].includes(req.stage)
    await tx.qcInspection.create({ data: { unitId, inspectorId: actorId, checklist: answers.checklist, result: input.result, note: answers.note } })
    let createdAssetId: string | null = null
    if (input.result === "PASS") {
      await tx.receivedUnit.update({ where: { id: unitId }, data: { status: "PASSED" } })
      const line = await tx.poLine.findUniqueOrThrow({ where: { id: unit.poLineId } })
      const warrantyMonths = po.quotation.warrantyMonths ?? req.category.defaultWarrantyMonths ?? null
      const start = unit.receipt.receivedAt
      const asset = await tx.asset.create({
        data: {
          assetTag: await nextNumber(tx, "AST"), categoryId: req.categoryId,
          name: [unit.brand, unit.model].filter(Boolean).join(" ") || req.category.name,
          brand: unit.brand, model: unit.model, serialNumber: unit.serialNumber, source: "QC_PASSED", receivedUnitId: unit.id,
          vendorId: po.vendorId, purchaseCost: line.unitPrice, purchaseDate: start,
          warrantyMonths, warrantyStart: warrantyMonths != null ? start : null, warrantyEnd: warrantyMonths != null ? addMonthsDhaka(start, warrantyMonths) : null,
          usefulLifeMonths: req.category.defaultUsefulLifeMonths, reservedForRequisitionId: live ? req.id : null,
        },
      })
      createdAssetId = asset.id
      await writeAudit(tx, { entity: "ASSET", entityId: asset.id, action: "CREATE", changedBy: actorId, after: { assetTag: asset.assetTag, source: "QC_PASSED", unitId } })
    } else {
      await tx.receivedUnit.update({ where: { id: unitId }, data: { status: "FAILED_RETURNED" } })
      // The vendor owes a replacement, so the PO is waiting again. Lock the PO and recount after the lock,
      // or a delivery committing at the same moment leaves it RECEIVED with a unit missing (P3 review I-1).
      if (live) {
        await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${po.id} FOR UPDATE`
        const fresh = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, include: { lines: true } })
        if (fresh.status === "RECEIVED" || fresh.status === "PARTIALLY_RECEIVED") {
          const total = fresh.lines.reduce((n, l) => n + l.quantity, 0)
          const liveUnits = [...(await liveUnitsByLine(tx, po.id)).values()].reduce((a, b) => a + b, 0)
          await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: liveUnits >= total ? "RECEIVED" : "PARTIALLY_RECEIVED" } })
        }
      }
    }
    await writeAudit(tx, { entity: "QC", entityId: unitId, action: "INSPECT", changedBy: actorId, after: { result: input.result }, note: answers.note })
    const moved = await recomputeStage(tx, req.id, actorId)
    const ref = req.refNo ?? po.poNo
    if (input.result === "FAIL") {
      // Same news, each to a page they can open: the Store records the replacement
      // on the delivery page; Procurement (no receiving access) follows the PO.
      const store = (await holdersOf("receiving.manage")).filter((id) => id !== actorId)
      const buyers = (await holdersOf("po.manage")).filter((id) => id !== actorId && !store.includes(id))
      const title = `A unit failed QC: replacement needed (${po.poNo})`
      if (store.length) notes.push(await emitNotification(tx, { userIds: store, kind: "QC_FAILED", title, body: answers.note ?? undefined, link: `/receiving/${po.id}`, entity: "PO", entityId: po.id }))
      if (buyers.length) notes.push(await emitNotification(tx, { userIds: buyers, kind: "QC_FAILED", title, body: answers.note ?? undefined, link: `/purchase-orders/${po.id}`, entity: "PO", entityId: po.id }))
    } else if (moved.to === "AWAITING_HANDOVER" && moved.from !== "AWAITING_HANDOVER") {
      notes.push(await emitNotification(tx, { userIds: await holdersOf("assignment.manage", { excludeUserId: actorId }), kind: "READY_FOR_HANDOVER", title: `Ready for handover (${ref})`, link: `/requisitions/${req.id}`, entity: "REQUISITION", entityId: req.id }))
    }
    return createdAssetId
  }).catch((err: unknown) => {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new AppError(409, "Another item already has this serial number. Correct the unit's serial first.")
    throw err
  })
  await sendAll(notes)
  const unit = await getUnit(unitId, actorId)
  return { unit, asset: assetId ? unit.asset ?? serializeAsset(await prisma.asset.findUniqueOrThrow({ where: { id: assetId }, include: UNIT_INCLUDE.asset.include }), access.permissions) : null }
}

export interface QcQueueRow {
  unitId: string
  grnNo: string
  receivedAt: string
  itemName: string
  requisitionRef: string | null
  serialNumber: string | null
  brand: string | null
  model: string | null
}

export async function qcQueue(viewerId: string): Promise<QcQueueRow[]> {
  await requireQc(viewerId)
  const units = await prisma.receivedUnit.findMany({ where: { status: "AWAITING_QC" }, include: UNIT_INCLUDE, orderBy: { createdAt: "asc" } })
  return units.map((u) => ({
    unitId: u.id, grnNo: u.receipt.grnNo, receivedAt: u.receipt.receivedAt.toISOString(), itemName: u.receipt.po.requisition.category.name,
    requisitionRef: u.receipt.po.requisition.refNo, serialNumber: u.serialNumber, brand: u.brand, model: u.model,
  }))
}
