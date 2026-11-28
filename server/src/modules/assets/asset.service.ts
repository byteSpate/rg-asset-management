import { env } from "../../config/env"
import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { renderPdf } from "../../core/pdf"
import { getAccess, type Access } from "../../core/permissions.service"
import type { PermissionKey } from "../../core/permissions"
import { Prisma, type Asset } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { checkAnswers, type InspectInput } from "../qc/qc.service"
import { serialKey } from "../receiving/receiving.service"
import { requireNote } from "../requisitions/requisition.service"
import { renderLabelSheet, type Label } from "./asset.labels"
import { serializeAsset, type AssetStatus, type AssetView } from "./asset.serialize"
import { addMonthsDhaka } from "./asset.tag"

export const ASSET_INCLUDE = {
  category: { select: { id: true, name: true, code: true, qcChecklist: true } },
  vendor: { select: { id: true, name: true } },
  reservedFor: { select: { id: true, refNo: true } },
  assignments: { where: { returnedAt: null }, include: { user: { select: { id: true, fullName: true, idCode: true } } } },
} satisfies Prisma.AssetInclude

type AssetFull = Prisma.AssetGetPayload<{ include: typeof ASSET_INCLUDE }>

const STAFF_VIEW: readonly PermissionKey[] = ["asset.view_all", "receiving.manage", "qc.inspect"]
const isStaff = (a: Access) => STAFF_VIEW.some((k) => a.permissions.has(k))
const view = (a: AssetFull, perms: ReadonlySet<PermissionKey>) => serializeAsset(a, perms, { open: a.assignments[0] ?? null })

/** Staff who work with items see any item; the holder sees their own (without cost or vendor); everyone else 404. */
async function loadVisible(id: string, viewerId: string): Promise<{ asset: AssetFull; access: Access; perms: ReadonlySet<PermissionKey> }> {
  const access = await getAccess(viewerId)
  const asset = await prisma.asset.findUnique({ where: { id }, include: ASSET_INCLUDE })
  if (!asset) throw new AppError(404, "Item not found")
  if (isStaff(access)) return { asset, access, perms: access.permissions }
  if (asset.assignments[0]?.userId === viewerId) return { asset, access, perms: new Set<PermissionKey>() }
  throw new AppError(404, "Item not found")
}

export async function getAsset(id: string, viewerId: string): Promise<AssetView> {
  const { asset, perms } = await loadVisible(id, viewerId)
  return view(asset, perms)
}

export interface AssetFilter {
  q?: string
  status?: AssetStatus
  categoryId?: string
  holderId?: string
  /** Only active items whose useful life hasn't been confirmed yet (the "Confirm useful life" home item). */
  unconfirmed?: boolean
}

export const STATUS_WHERE: Record<AssetStatus, Prisma.AssetWhereInput> = {
  RETIRED: { lifecycle: "RETIRED" },
  IN_USE: { lifecycle: "ACTIVE", assignments: { some: { returnedAt: null } } },
  RESERVED: { lifecycle: "ACTIVE", assignments: { none: { returnedAt: null } }, reservedForRequisitionId: { not: null } },
  IN_STORE: { lifecycle: "ACTIVE", assignments: { none: { returnedAt: null } }, reservedForRequisitionId: null },
}

export async function listAssets(viewerId: string, f: AssetFilter): Promise<AssetView[]> {
  const access = await getAccess(viewerId)
  if (!access.permissions.has("asset.view_all")) throw new AppError(403, "You can't see the item register.")
  const q = f.q?.trim()
  const where: Prisma.AssetWhereInput = {
    ...(f.unconfirmed ? { AND: [{ lifecycle: "ACTIVE" }, { usefulLifeConfirmedAt: null }] } : {}),
    ...(f.status ? STATUS_WHERE[f.status] : {}),
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.holderId ? { assignments: { some: { returnedAt: null, userId: f.holderId } } } : {}),
    ...(q
      ? {
          OR: [
            { assetTag: { contains: q, mode: "insensitive" } }, { serialNumber: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } }, { model: { contains: q, mode: "insensitive" } },
            { assignments: { some: { returnedAt: null, user: { OR: [{ fullName: { contains: q, mode: "insensitive" } }, { idCode: { contains: q, mode: "insensitive" } }] } } } },
          ],
        }
      : {}),
  }
  const rows = await prisma.asset.findMany({ where, include: ASSET_INCLUDE, orderBy: { assetTag: "asc" }, take: 500 })
  return rows.map((a) => view(a, access.permissions))
}

export async function myItems(userId: string): Promise<AssetView[]> {
  const rows = await prisma.asset.findMany({ where: { assignments: { some: { returnedAt: null, userId } } }, include: ASSET_INCLUDE, orderBy: { assetTag: "asc" } })
  return rows.map((a) => view(a, new Set()))
}

export interface HistoryEvent {
  at: string
  kind: "IMPORTED" | "RECEIVED" | "QC_PASSED" | "QC_FAILED" | "HANDED_OVER" | "ACKNOWLEDGED" | "RETURNED" | "RETURNED_ON_LEAVING" | "HANDOVER_CORRECTED" | "CORRECTED" | "USEFUL_LIFE" | "RETIRED"
  title: string
  detail: string | null
  actorName: string | null
}

/** One timeline for the item page (01 §6): never edited, oldest first. */
export async function getAssetHistory(id: string, viewerId: string): Promise<HistoryEvent[]> {
  const { asset } = await loadVisible(id, viewerId)
  const [assignments, corrections, unit] = await Promise.all([
    prisma.assetAssignment.findMany({ where: { assetId: id }, include: { user: { select: { fullName: true, idCode: true } } }, orderBy: { assignedAt: "asc" } }),
    prisma.correction.findMany({ where: { entityType: "ASSET", entityId: id }, orderBy: { at: "asc" } }),
    asset.receivedUnitId ? prisma.receivedUnit.findUnique({ where: { id: asset.receivedUnitId }, include: { receipt: true, inspections: { orderBy: { inspectedAt: "asc" } } } }) : null,
  ])
  const actorIds = new Set<string>()
  assignments.forEach((a) => { actorIds.add(a.assignedBy); if (a.returnedTo) actorIds.add(a.returnedTo) })
  corrections.forEach((c) => actorIds.add(c.actorId))
  unit?.inspections.forEach((i) => actorIds.add(i.inspectorId))
  if (unit) actorIds.add(unit.receipt.receivedBy)
  if (asset.retiredBy) actorIds.add(asset.retiredBy)
  if (asset.usefulLifeConfirmedBy) actorIds.add(asset.usefulLifeConfirmedBy)
  const names = new Map((await prisma.user.findMany({ where: { id: { in: [...actorIds] } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]))
  const who = (id: string | null | undefined) => (id ? names.get(id) ?? "Unknown" : null)

  const ev: (HistoryEvent & { order: number })[] = []
  const push = (e: Omit<HistoryEvent, "at"> & { at: Date }, order: number) => ev.push({ ...e, at: e.at.toISOString(), order })
  if (unit) {
    push({ at: unit.receipt.receivedAt, kind: "RECEIVED", title: `Received on ${unit.receipt.grnNo}`, detail: null, actorName: who(unit.receipt.receivedBy) }, 0)
    unit.inspections.forEach((i, n) =>
      push({ at: i.inspectedAt, kind: i.result === "PASS" ? "QC_PASSED" : "QC_FAILED", title: `${n > 0 ? "QC re-check" : "QC"} ${i.result === "PASS" ? "passed" : "failed"}`, detail: i.note, actorName: who(i.inspectorId) }, 1))
  } else {
    push({ at: asset.createdAt, kind: "IMPORTED", title: "Added at go-live (existing stock)", detail: null, actorName: null }, 0)
  }
  for (const a of assignments) {
    push({ at: a.assignedAt, kind: "HANDED_OVER", title: `Handed to ${a.user.fullName} (${a.user.idCode})`, detail: [`Condition ${a.conditionOut.toLowerCase()}`, a.issueNote].filter(Boolean).join(" · "), actorName: who(a.assignedBy) }, 2)
    if (a.acknowledgedAt) push({ at: a.acknowledgedAt, kind: "ACKNOWLEDGED", title: `${a.user.fullName} confirmed receipt`, detail: null, actorName: a.user.fullName }, 3)
    if (a.returnedAt) {
      const kind = a.returnReason === "LEFT_COMPANY" ? "RETURNED_ON_LEAVING" : a.returnReason === "CORRECTION" ? "HANDOVER_CORRECTED" : "RETURNED"
      const title = kind === "RETURNED_ON_LEAVING" ? `Returned on leaving (${a.user.fullName})` : kind === "HANDOVER_CORRECTED" ? `Handover to ${a.user.fullName} corrected` : `Returned by ${a.user.fullName}`
      push({ at: a.returnedAt, kind, title, detail: [a.conditionIn ? `Condition ${a.conditionIn.toLowerCase()}` : null, a.returnNote].filter(Boolean).join(" · ") || null, actorName: who(a.returnedTo) }, 1)
    }
  }
  for (const c of corrections) push({ at: c.at, kind: "CORRECTED", title: `Corrected ${c.field}: ${JSON.stringify(c.oldValue)} → ${JSON.stringify(c.newValue)}`, detail: c.reason, actorName: who(c.actorId) }, 4)
  if (asset.usefulLifeConfirmedAt) push({ at: asset.usefulLifeConfirmedAt, kind: "USEFUL_LIFE", title: `Useful life confirmed: ${asset.usefulLifeMonths} months`, detail: null, actorName: who(asset.usefulLifeConfirmedBy) }, 5)
  if (asset.retiredAt) push({ at: asset.retiredAt, kind: "RETIRED", title: "Retired", detail: asset.retirementReason, actorName: who(asset.retiredBy) }, 6)
  return ev.sort((a, b) => a.at.localeCompare(b.at) || a.order - b.order).map(({ order: _o, ...e }) => e)
}

async function requirePerm(actorId: string, key: PermissionKey, message: string): Promise<Access> {
  const access = await getAccess(actorId)
  if (!access.permissions.has(key)) throw new AppError(403, message)
  return access
}

async function reload(id: string, access: Access): Promise<AssetView> {
  return view(await prisma.asset.findUniqueOrThrow({ where: { id }, include: ASSET_INCLUDE }), access.permissions)
}

/** Locks the item and reads it with its open assignment. */
async function lockForChange(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Asset" WHERE id = ${id} FOR UPDATE`
  const asset = await tx.asset.findUnique({ where: { id } })
  if (!asset) throw new AppError(404, "Item not found")
  const open = await tx.assetAssignment.findFirst({ where: { assetId: id, returnedAt: null } })
  return { asset, open }
}

export async function setUsefulLife(id: string, actorId: string, months: number): Promise<AssetView> {
  const access = await requirePerm(actorId, "asset.useful_life", "Only the IT Manager confirms useful life.")
  if (!Number.isInteger(months) || months < 1 || months > 240) throw new AppError(400, "months: Use 1 to 240 months.")
  await prisma.$transaction(async (tx) => {
    const { asset } = await lockForChange(tx, id)
    await tx.asset.update({ where: { id }, data: { usefulLifeMonths: months, usefulLifeConfirmedBy: actorId, usefulLifeConfirmedAt: new Date() } })
    await writeAudit(tx, { entity: "ASSET", entityId: id, action: "UPDATE", changedBy: actorId, before: { usefulLifeMonths: asset.usefulLifeMonths }, after: { usefulLifeMonths: months, confirmed: true } })
  })
  return reload(id, access)
}

/** Irreversible. Only for an item in the store: return or release it first. */
export async function retire(id: string, actorId: string, reasonText: string): Promise<AssetView> {
  const access = await requirePerm(actorId, "asset.retire", "Only the IT Manager retires items.")
  const reason = requireNote(reasonText, "why it is being retired")
  await prisma.$transaction((tx) => retireInTx(tx, id, actorId, reason))
  return reload(id, access)
}

async function retireInTx(tx: Prisma.TransactionClient, id: string, actorId: string, reason: string) {
  const { asset, open } = await lockForChange(tx, id)
  if (asset.lifecycle === "RETIRED") throw new AppError(409, "This item is already retired.")
  if (open) throw new AppError(409, "Someone holds this item. Take it back first.")
  if (asset.reservedForRequisitionId) throw new AppError(409, "This item is reserved for a requisition. Release it first.")
  await tx.asset.update({ where: { id }, data: { lifecycle: "RETIRED", retiredAt: new Date(), retiredBy: actorId, retirementReason: reason, needsRecheck: false } })
  await writeAudit(tx, { entity: "ASSET", entityId: id, action: "RETIRE", changedBy: actorId, note: reason })
}

export type CorrectableField = "serialNumber" | "brand" | "model" | "location" | "warrantyMonths"

/** D-28: a mistyped detail, fixed with a reason; the old value stays in the history. */
export async function correctAsset(id: string, actorId: string, input: { field: CorrectableField; value: string | number | null; reason: string }): Promise<AssetView> {
  const access = await requirePerm(actorId, "asset.manage", "You can't correct item details.")
  const reason = requireNote(input.reason, "why it is being corrected")
  let value: string | number | null = input.value
  if (input.field === "warrantyMonths") {
    if (value !== null && (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 120)) throw new AppError(400, "value: Use 0 to 120 months.")
  } else {
    value = typeof value === "string" ? value.trim() || null : null
    if (input.field === "serialNumber" && value) {
      const k = serialKey(value)
      const clash = await prisma.asset.findFirst({ where: { id: { not: id }, serialNumber: { equals: k, mode: "insensitive" } } })
      const live = await prisma.receivedUnit.findFirst({ where: { serialKey: k, status: { not: "FAILED_RETURNED" }, asset: { isNot: { id } } } })
      if (clash || live) throw new AppError(400, "value: Another item already has this serial number.")
    }
  }
  await prisma.$transaction(async (tx) => {
    const { asset } = await lockForChange(tx, id)
    if (asset.lifecycle === "RETIRED") throw new AppError(409, "A retired item can't be changed.")
    const old = asset[input.field]
    const data: Prisma.AssetUpdateInput = { [input.field]: value }
    if (input.field === "warrantyMonths") {
      const start = asset.warrantyStart ?? asset.purchaseDate
      data.warrantyStart = value == null ? null : start
      data.warrantyEnd = value == null || !start ? null : addMonthsDhaka(start, value as number)
    }
    await tx.asset.update({ where: { id }, data })
    // The delivery record follows, so the old serial is free and the new one is "taken" for receiving (P6).
    if (input.field === "serialNumber" && asset.receivedUnitId) {
      await tx.receivedUnit.update({ where: { id: asset.receivedUnitId }, data: { serialNumber: value as string | null, serialKey: value ? serialKey(value as string) : null } })
    }
    await tx.correction.create({ data: { entityType: "ASSET", entityId: id, field: input.field, oldValue: (old ?? null) as Prisma.InputJsonValue, newValue: (value ?? null) as Prisma.InputJsonValue, reason, actorId } })
    await writeAudit(tx, { entity: "ASSET", entityId: id, action: "CORRECT", changedBy: actorId, before: { [input.field]: old }, after: { [input.field]: value }, note: reason })
  }).catch((err: unknown) => {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new AppError(400, "value: Another item already has this serial number.")
    throw err
  })
  return reload(id, access)
}

/** D-28: QC passed by mistake. The IT Manager sends it back to QC; it must be in the store. */
export async function requestRecheck(id: string, actorId: string): Promise<AssetView> {
  const access = await requirePerm(actorId, "asset.manage", "You can't send items for a QC re-check.")
  await prisma.$transaction(async (tx) => {
    const { asset, open } = await lockForChange(tx, id)
    if (asset.lifecycle === "RETIRED") throw new AppError(409, "This item is retired.")
    if (open) throw new AppError(409, "Someone holds this item. Take it back first.")
    if (asset.reservedForRequisitionId) throw new AppError(409, "This item is reserved for a requisition. Release it first.")
    await tx.asset.update({ where: { id }, data: { needsRecheck: true } })
    await writeAudit(tx, { entity: "ASSET", entityId: id, action: "RECHECK", changedBy: actorId, after: { needsRecheck: true } })
  })
  return reload(id, access)
}

/** QC records the re-check. A fail retires the item with "Failed QC re-check: <note>". */
export async function recheck(id: string, actorId: string, input: InspectInput): Promise<AssetView> {
  const access = await requirePerm(actorId, "qc.inspect", "Only QC re-checks items.")
  const pre = await prisma.asset.findUnique({ where: { id }, include: { category: true } })
  if (!pre) throw new AppError(404, "Item not found")
  const items = Array.isArray(pre.category.qcChecklist) ? (pre.category.qcChecklist as unknown[]).filter((x): x is string => typeof x === "string") : []
  const answers = checkAnswers(input, items)
  await prisma.$transaction(async (tx) => {
    const { asset } = await lockForChange(tx, id)
    if (!asset.needsRecheck) throw new AppError(409, "This item isn't waiting for a QC re-check.")
    if (asset.receivedUnitId) await tx.qcInspection.create({ data: { unitId: asset.receivedUnitId, inspectorId: actorId, checklist: answers.checklist, result: input.result, note: answers.note } })
    await writeAudit(tx, { entity: "QC", entityId: id, action: "INSPECT", changedBy: actorId, after: { result: input.result, recheck: true }, note: answers.note })
    if (input.result === "FAIL") await retireInTx(tx, id, actorId, `Failed QC re-check: ${answers.note}`)
    else await tx.asset.update({ where: { id }, data: { needsRecheck: false } })
  })
  return reload(id, access)
}

/** After a leaver's auto-return (or any doubt): the IT Officer has looked at it. */
export async function clearNeedsCheck(id: string, actorId: string, input: { condition: string; note?: string | null }): Promise<AssetView> {
  const access = await requirePerm(actorId, "assignment.manage", "Only the IT Officer checks returned items.")
  await prisma.$transaction(async (tx) => {
    const { asset } = await lockForChange(tx, id)
    if (!asset.needsCheck) throw new AppError(409, "This item isn't waiting for a check.")
    await tx.asset.update({ where: { id }, data: { needsCheck: false } })
    await writeAudit(tx, { entity: "ASSET", entityId: id, action: "CHECK", changedBy: actorId, after: { condition: input.condition }, note: input.note?.trim() || null })
  })
  return reload(id, access)
}

const toLabel = (a: Pick<Asset, "id" | "assetTag" | "name">): Label => ({ tag: a.assetTag, name: a.name, url: `${env.APP_URL}/assets/${a.id}` })

export async function assetLabels(id: string, viewerId: string): Promise<Label[]> {
  const access = await getAccess(viewerId)
  if (!isStaff(access)) throw new AppError(404, "Item not found")
  const a = await prisma.asset.findUnique({ where: { id } })
  if (!a) throw new AppError(404, "Item not found")
  return [toLabel(a)]
}

export async function receiptLabels(receiptId: string, viewerId: string): Promise<Label[]> {
  const access = await getAccess(viewerId)
  if (!isStaff(access)) throw new AppError(404, "Delivery not found")
  const g = await prisma.goodsReceipt.findUnique({ where: { id: receiptId } })
  if (!g) throw new AppError(404, "Delivery not found")
  const assets = await prisma.asset.findMany({ where: { receivedUnit: { receiptId } }, orderBy: { assetTag: "asc" } })
  return assets.map(toLabel)
}

export async function labelsPdf(labels: Label[]): Promise<Buffer> {
  if (labels.length === 0) throw new AppError(409, "No items have passed QC on this delivery yet.")
  return renderPdf(await renderLabelSheet(labels), { format: "A4", printBackground: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } })
}
