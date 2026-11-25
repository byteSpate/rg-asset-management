import { writeAudit } from "../../core/audit"
import { emitNotification } from "../../core/notify"
import { holdersOf } from "../../core/permissions.service"
import type { Prisma } from "../../generated/prisma/client"
import { afterCancel, moveStage } from "../requisitions/requisition.service"
import { registerDeactivationHook } from "../users/users.service"
import { closeOpen } from "./assignment.service"

const OPEN_STAGES = ["DRAFT", "DEPT_REVIEW", "IT_DECISION", "QUOTATION", "QUOTE_APPROVAL", "PO_DRAFT", "PO_APPROVAL", "AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER"] as const

/**
 * 01 §6 "Employee leaves", inside the deactivation transaction:
 * items return as "needs check", open requisitions are cancelled ("requester left").
 * Ruling: notifications are in-app only here; the hook runs inside the caller's
 * transaction and can't email after commit.
 */
export async function onLeaver(tx: Prisma.TransactionClient, userId: string, actorId: string): Promise<void> {
  const returned: string[] = []
  const open = await tx.assetAssignment.findMany({ where: { userId, returnedAt: null }, include: { asset: { select: { id: true, assetTag: true } } } })
  for (const a of open) {
    await tx.$queryRaw`SELECT id FROM "Asset" WHERE id = ${a.assetId} FOR UPDATE`
    // Re-read after the lock: it may have been returned a moment ago (P6).
    const still = await tx.assetAssignment.findFirst({ where: { id: a.id, returnedAt: null } })
    if (!still) continue
    await closeOpen(tx, still, actorId, { conditionIn: "UNKNOWN", note: "returned on leaving", reason: "LEFT_COMPANY" })
    await tx.asset.update({ where: { id: a.assetId }, data: { needsCheck: true } })
    returned.push(a.asset.assetTag)
    await writeAudit(tx, { entity: "ASSET", entityId: a.assetId, action: "RETURN", changedBy: actorId, after: { from: userId, reason: "LEFT_COMPANY" } })
  }
  if (returned.length > 0) {
    await emitNotification(tx, {
      userIds: await holdersOf("assignment.manage"), kind: "LEAVER_ITEMS",
      title: `Collect and check ${returned.length} item${returned.length === 1 ? "" : "s"} from a leaver`,
      body: returned.join(", "), link: "/items?status=needs-check",
    })
  }
  const reqs = await tx.requisition.findMany({ where: { requesterId: userId, stage: { in: [...OPEN_STAGES] } }, select: { id: true } })
  const buyers = reqs.length ? await holdersOf("po.manage") : []
  for (const r of reqs) {
    await moveStage(tx, r.id, "cancel", actorId, { audit: "CANCEL", note: "requester left" })
    await afterCancel(tx, r.id, actorId, buyers)
  }
}

let registered = false
export function registerLeaverHook(): void {
  if (registered) return
  registered = true
  registerDeactivationHook(onLeaver)
}
