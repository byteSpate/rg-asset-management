import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { emitNotification, type NotificationInput } from "../../core/notify"
import { getAccess } from "../../core/permissions.service"
import { Prisma, type AssetAssignment, type AssetCondition } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { moveStage, requireNote, sendAll } from "../requisitions/requisition.service"

type Tx = Prisma.TransactionClient

async function requireOfficer(actorId: string) {
  const access = await getAccess(actorId)
  if (!access.permissions.has("assignment.manage")) throw new AppError(403, "Only the IT Officer hands items over and takes them back.")
  return access
}

/** Locks the item row: every custody change for one item happens one at a time. */
async function lockAsset(tx: Tx, assetId: string) {
  await tx.$queryRaw`SELECT id FROM "Asset" WHERE id = ${assetId} FOR UPDATE`
  const asset = await tx.asset.findUnique({ where: { id: assetId } })
  if (!asset) throw new AppError(404, "Item not found")
  const open = await tx.assetAssignment.findFirst({ where: { assetId, returnedAt: null } })
  return { asset, open }
}

async function activeUser(tx: Tx, userId: string) {
  // FOR SHARE waits for a deactivation in flight, so nobody is handed an item as they leave (P6).
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR SHARE`
  const u = await tx.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true, fullName: true } })
  if (!u || !u.isActive) throw new AppError(400, "userId: Pick an active person.")
  return u
}

/** A unique-index clash means someone else changed custody at the same moment. */
function raceTo409(err: unknown): never {
  // P2034: Postgres gave up on a write conflict or deadlock; the other change won.
  if (err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2034" || /deadlock/i.test(err.message))) throw new AppError(409, "Someone else changed this at the same moment. Refresh and try again.")
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new AppError(409, "Someone else just changed who holds this item. Refresh.")
  throw err
}

export interface HandoverInput {
  assetId: string
  conditionOut: AssetCondition
  note?: string | null
}

/** Step 8: a reserved item goes to the requester. The requisition closes with its last reserved item. */
export async function handover(requisitionId: string, actorId: string, input: HandoverInput): Promise<AssetAssignment> {
  await requireOfficer(actorId)
  let notes: NotificationInput[] = []
  const created = await prisma.$transaction(async (tx) => {
    // Requisition first, then the item: the same order as cancel and the leaver flow (P4 review I-1).
    await tx.$queryRaw`SELECT id FROM "Requisition" WHERE id = ${requisitionId} FOR UPDATE`
    const { asset, open } = await lockAsset(tx, input.assetId)
    const req = await tx.requisition.findUnique({ where: { id: requisitionId } })
    if (!req) throw new AppError(404, "Requisition not found")
    if (req.stage !== "AWAITING_HANDOVER") throw new AppError(409, "This requisition is not waiting for a handover.")
    if (asset.needsRecheck) throw new AppError(409, "This item is waiting for a QC re-check.")
    if (asset.reservedForRequisitionId !== requisitionId || open || asset.lifecycle !== "ACTIVE") throw new AppError(409, "This item is not reserved for this requisition any more. Refresh.")
    await activeUser(tx, req.requesterId)
    const a = await tx.assetAssignment.create({
      data: { assetId: asset.id, userId: req.requesterId, requisitionId, assignedBy: actorId, conditionOut: input.conditionOut, issueNote: input.note?.trim() || null },
    })
    await tx.asset.update({ where: { id: asset.id }, data: { reservedForRequisitionId: null } })
    await writeAudit(tx, { entity: "ASSET", entityId: asset.id, action: "HANDOVER", changedBy: actorId, after: { userId: req.requesterId, requisitionId, conditionOut: input.conditionOut } })
    notes.push(await emitNotification(tx, {
      userIds: [req.requesterId], kind: "HANDED_OVER", title: `${asset.assetTag} has been handed to you. Confirm you received it.`,
      link: `/my-items`, entity: "ASSET", entityId: asset.id,
    }))
    const left = await tx.asset.count({ where: { reservedForRequisitionId: requisitionId } })
    if (left === 0) {
      await moveStage(tx, requisitionId, "handover_complete", actorId, { audit: "HANDOVER" })
      notes.push(await emitNotification(tx, { userIds: [req.requesterId], kind: "REQUISITION_CLOSED", title: `${req.refNo ?? "Your requisition"} is complete`, link: `/requisitions/${requisitionId}`, entity: "REQUISITION", entityId: requisitionId }))
    }
    return a
  }).catch(raceTo409)
  await sendAll(notes)
  return created
}

/** The holder confirms they have it. Only the holder, once. */
export async function acknowledge(assignmentId: string, userId: string): Promise<AssetAssignment> {
  const a = await prisma.assetAssignment.findUnique({ where: { id: assignmentId } })
  if (!a || a.userId !== userId) throw new AppError(404, "Handover not found")
  if (a.returnedAt) throw new AppError(409, "This item has already been returned.")
  // The confirmation and its audit row are one write (P6).
  await prisma.$transaction(async (tx) => {
    const updated = await tx.assetAssignment.updateMany({ where: { id: assignmentId, acknowledgedAt: null, returnedAt: null }, data: { acknowledgedAt: new Date() } })
    if (updated.count === 0) throw new AppError(409, "You have already confirmed this one.")
    await writeAudit(tx, { entity: "ASSET", entityId: a.assetId, action: "ACKNOWLEDGE", changedBy: userId })
  })
  return prisma.assetAssignment.findUniqueOrThrow({ where: { id: assignmentId } })
}

/** Closes the open assignment inside `tx`. */
export async function closeOpen(
  tx: Tx,
  open: AssetAssignment,
  actorId: string,
  close: { conditionIn: AssetCondition; note?: string | null; reason: "RETURNED" | "REASSIGNED" | "LEFT_COMPANY" | "CORRECTION" }
) {
  await tx.assetAssignment.update({
    where: { id: open.id },
    data: { returnedAt: new Date(), returnedTo: actorId, conditionIn: close.conditionIn, returnNote: close.note?.trim() || null, returnReason: close.reason },
  })
}

export async function returnAsset(assetId: string, actorId: string, input: { conditionIn: AssetCondition; note?: string | null }): Promise<AssetAssignment> {
  await requireOfficer(actorId)
  return prisma.$transaction(async (tx) => {
    const { open } = await lockAsset(tx, assetId)
    if (!open) throw new AppError(409, "Nobody holds this item right now.")
    await closeOpen(tx, open, actorId, { conditionIn: input.conditionIn, note: input.note, reason: "RETURNED" })
    await writeAudit(tx, { entity: "ASSET", entityId: assetId, action: "RETURN", changedBy: actorId, after: { from: open.userId, conditionIn: input.conditionIn } })
    return tx.assetAssignment.findUniqueOrThrow({ where: { id: open.id } })
  })
}

/** Gives an item in the store to someone (reassignment, go-live stock). */
export async function assign(assetId: string, actorId: string, input: { userId: string; conditionOut: AssetCondition; note?: string | null }): Promise<AssetAssignment> {
  await requireOfficer(actorId)
  let notes: NotificationInput[] = []
  const a = await prisma.$transaction(async (tx) => {
    const { asset, open } = await lockAsset(tx, assetId)
    if (asset.lifecycle !== "ACTIVE") throw new AppError(409, "This item is retired.")
    if (open) throw new AppError(409, "Someone holds this item. Take it back first.")
    if (asset.reservedForRequisitionId) throw new AppError(409, "This item is reserved for a requisition. Hand it over from that requisition.")
    if (asset.needsRecheck) throw new AppError(409, "This item is waiting for a QC re-check.")
    await activeUser(tx, input.userId)
    const created = await tx.assetAssignment.create({ data: { assetId, userId: input.userId, assignedBy: actorId, conditionOut: input.conditionOut, issueNote: input.note?.trim() || null } })
    await tx.asset.update({ where: { id: assetId }, data: { needsCheck: false } })
    await writeAudit(tx, { entity: "ASSET", entityId: assetId, action: "ASSIGN", changedBy: actorId, after: { userId: input.userId, conditionOut: input.conditionOut } })
    notes.push(await emitNotification(tx, { userIds: [input.userId], kind: "HANDED_OVER", title: `${asset.assetTag} has been handed to you. Confirm you received it.`, link: "/my-items", entity: "ASSET", entityId: assetId }))
    return created
  }).catch(raceTo409)
  await sendAll(notes)
  return a
}

/** D-28: the wrong person got it. Close as CORRECTION, open for the right person, same requisition. */
export async function correctHandover(assetId: string, actorId: string, input: { userId: string; reason: string }): Promise<AssetAssignment> {
  await requireOfficer(actorId)
  const reason = requireNote(input.reason, "why the handover was wrong")
  let notes: NotificationInput[] = []
  const a = await prisma.$transaction(async (tx) => {
    const { asset, open } = await lockAsset(tx, assetId)
    if (!open) throw new AppError(409, "Nobody holds this item right now.")
    if (open.userId === input.userId) throw new AppError(400, "userId: That person already holds it.")
    await activeUser(tx, input.userId)
    await closeOpen(tx, open, actorId, { conditionIn: open.conditionOut, note: reason, reason: "CORRECTION" })
    const created = await tx.assetAssignment.create({
      data: { assetId, userId: input.userId, requisitionId: open.requisitionId, assignedBy: actorId, conditionOut: open.conditionOut, issueNote: `Correction: ${reason}` },
    })
    await writeAudit(tx, { entity: "ASSET", entityId: assetId, action: "CORRECT", changedBy: actorId, before: { userId: open.userId }, after: { userId: input.userId }, note: reason })
    notes.push(await emitNotification(tx, { userIds: [input.userId], kind: "HANDED_OVER", title: `${asset.assetTag} is now recorded as yours. Confirm you have it.`, link: "/my-items", entity: "ASSET", entityId: assetId }))
    return created
  }).catch(raceTo409)
  await sendAll(notes)
  return a
}
