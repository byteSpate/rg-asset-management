import prisma from "../../config/prisma"
import { registerWaitingProvider } from "../dashboard/dashboard.waiting"

/** P1 queues on "Waiting for me": department check and IT decision (01-product-design §7). */
export function registerRequisitionQueues(): void {
  registerWaitingProvider(async ({ userId, access }) => {
    const p = access.permissions
    // Own department, plus (for HR) only checks routed to HR because the department had no other reviewer (D-05).
    const or: { departmentId?: string; deptReviewFallback?: boolean }[] = []
    if (p.has("requisition.dept_review")) or.push({ departmentId: access.departmentId })
    if (p.has("requisition.dept_review_any")) or.push({ deptReviewFallback: true })
    if (or.length === 0) return []
    const rows = await prisma.requisition.findMany({
      where: { stage: "DEPT_REVIEW", requesterId: { not: userId }, OR: or },
      include: { category: { select: { name: true } }, department: { select: { name: true } }, stages: { where: { leftAt: null } } },
    })
    return rows.map((r) => ({
      kind: "REQ_DEPT_REVIEW",
      refNo: r.refNo ?? "",
      title: `${r.category.name} ×${r.quantity} · ${r.department.name}`,
      stageLabel: "Department check",
      since: (r.stages[0]?.enteredAt ?? r.updatedAt).toISOString(),
      href: `/requisitions/${r.id}`,
    }))
  })

  registerWaitingProvider(async ({ access }) => {
    if (!access.permissions.has("requisition.it_decide")) return []
    const rows = await prisma.requisition.findMany({
      where: { stage: "IT_DECISION" },
      include: { category: { select: { name: true } }, department: { select: { name: true } }, stages: { where: { leftAt: null } } },
    })
    return rows.map((r) => ({
      kind: "REQ_IT_DECISION",
      refNo: r.refNo ?? "",
      title: `${r.category.name} ×${r.quantity} · ${r.department.name}`,
      stageLabel: "IT decision",
      since: (r.stages[0]?.enteredAt ?? r.updatedAt).toISOString(),
      href: `/requisitions/${r.id}`,
    }))
  })
}
