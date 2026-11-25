import { writeAudit } from "../../core/audit"
import type { Prisma, RequisitionStage } from "../../generated/prisma/client"
import { nextReceivingStage, recomputeTransition } from "../requisitions/requisition.machine"

/**
 * After a receive or an inspection: count the requisition's units and move it to where
 * 02 §4 says it belongs. A new stage entry opens only when the stage actually changes.
 * The caller holds the PO lock; this takes the requisition lock too.
 */
export async function recomputeStage(tx: Prisma.TransactionClient, requisitionId: string, actorId: string): Promise<{ from: RequisitionStage; to: RequisitionStage }> {
  await tx.$queryRaw`SELECT id FROM "Requisition" WHERE id = ${requisitionId} FOR UPDATE`
  const req = await tx.requisition.findUniqueOrThrow({ where: { id: requisitionId } })
  const units = await tx.receivedUnit.groupBy({
    by: ["status"],
    where: { receipt: { po: { requisitionId, status: { not: "CANCELLED" } } } },
    _count: { _all: true },
  })
  const n = (s: string) => units.find((u) => u.status === s)?._count._all ?? 0
  const target = nextReceivingStage({ quantity: req.quantity, passed: n("PASSED"), awaitingQc: n("AWAITING_QC") })
  const t = recomputeTransition(req.stage, target)
  if (!t) return { from: req.stage, to: req.stage }
  const now = new Date()
  await tx.requisitionStageEntry.updateMany({ where: { requisitionId, leftAt: null }, data: { leftAt: now, exitAction: t.exit, actorId } })
  await tx.requisitionStageEntry.create({ data: { requisitionId, stage: t.to, holderRole: t.holderRole!, enteredAt: now } })
  await tx.requisition.update({ where: { id: requisitionId }, data: { stage: t.to } })
  await writeAudit(tx, { entity: "REQUISITION", entityId: requisitionId, action: "ADVANCE", changedBy: actorId, before: { stage: req.stage }, after: { stage: t.to } })
  return { from: req.stage, to: t.to }
}

/** Units that still count against the PO: received and not returned to the vendor. */
export async function liveUnitsByLine(tx: Pick<Prisma.TransactionClient, "receivedUnit">, poId: string): Promise<Map<string, number>> {
  const rows = await tx.receivedUnit.groupBy({ by: ["poLineId"], where: { receipt: { poId }, status: { not: "FAILED_RETURNED" } }, _count: { _all: true } })
  return new Map(rows.map((r) => [r.poLineId, r._count._all]))
}
