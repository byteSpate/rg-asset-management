import prisma from "../../config/prisma"
import { registerWaitingProvider } from "../dashboard/dashboard.waiting"

/** P4 queues on "Waiting for me" (01 §7). */
export function registerAssignmentQueues(): void {
  registerWaitingProvider(async ({ access }) => {
    if (!access.permissions.has("assignment.manage")) return []
    const [reqs, checks] = await Promise.all([
      prisma.requisition.findMany({ where: { stage: "AWAITING_HANDOVER" }, include: { category: { select: { name: true } }, requester: { select: { fullName: true } }, stages: { where: { leftAt: null } } } }),
      prisma.asset.findMany({ where: { needsCheck: true, lifecycle: "ACTIVE" }, select: { id: true, assetTag: true, name: true, updatedAt: true } }),
    ])
    return [
      ...reqs.map((r) => ({ kind: "REQ_HANDOVER", refNo: r.refNo ?? "", title: `${r.category.name} ×${r.quantity} for ${r.requester.fullName}`, stageLabel: "Hand over", since: (r.stages[0]?.enteredAt ?? r.updatedAt).toISOString(), href: `/requisitions/${r.id}` })),
      ...checks.map((a) => ({ kind: "ASSET_CHECK", refNo: a.assetTag, title: `${a.name}: returned, needs a check`, stageLabel: "Check returned item", since: a.updatedAt.toISOString(), href: `/assets/${a.id}` })),
    ]
  })

  registerWaitingProvider(async ({ userId }) => {
    const mine = await prisma.assetAssignment.findMany({ where: { userId, returnedAt: null, acknowledgedAt: null }, include: { asset: { select: { assetTag: true, name: true } } } })
    return mine.map((a) => ({ kind: "ACKNOWLEDGE", refNo: a.asset.assetTag, title: a.asset.name, stageLabel: "Confirm you received it", since: a.assignedAt.toISOString(), href: "/my-items" }))
  })

  registerWaitingProvider(async ({ access }) => {
    if (!access.permissions.has("qc.inspect")) return []
    const items = await prisma.asset.findMany({ where: { needsRecheck: true, lifecycle: "ACTIVE" }, select: { id: true, assetTag: true, name: true, updatedAt: true } })
    return items.map((a) => ({ kind: "QC_RECHECK", refNo: a.assetTag, title: a.name, stageLabel: "QC re-check", since: a.updatedAt.toISOString(), href: `/assets/${a.id}` }))
  })

  // Go-live may bring hundreds of unconfirmed items, so this is one row, not one per item.
  registerWaitingProvider(async ({ access }) => {
    if (!access.permissions.has("asset.useful_life")) return []
    const where = { lifecycle: "ACTIVE" as const, usefulLifeConfirmedAt: null }
    const [count, oldest] = await Promise.all([prisma.asset.count({ where }), prisma.asset.findFirst({ where, orderBy: { createdAt: "asc" }, select: { createdAt: true } })])
    if (count === 0) return []
    return [{ kind: "USEFUL_LIFE", refNo: "", title: `${count} item${count === 1 ? "" : "s"} need their useful life confirmed`, stageLabel: "Confirm useful life", since: oldest!.createdAt.toISOString(), href: "/items?unconfirmed=1" }]
  })
}
