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

  // P2 buying queues.
  const BUYING: { stage: "QUOTATION" | "QUOTE_APPROVAL" | "PO_DRAFT" | "PO_APPROVAL"; perm: "quotation.manage" | "quotation.approve" | "po.manage" | "po.approve"; label: string }[] = [
    { stage: "QUOTATION", perm: "quotation.manage", label: "Get quotations" },
    { stage: "QUOTE_APPROVAL", perm: "quotation.approve", label: "Approve quotation" },
    { stage: "PO_DRAFT", perm: "po.manage", label: "Prepare PO" },
    { stage: "PO_APPROVAL", perm: "po.approve", label: "Approve PO" },
  ]
  registerWaitingProvider(async ({ access }) => {
    const mine = BUYING.filter((b) => access.permissions.has(b.perm))
    if (mine.length === 0) return []
    const rows = await prisma.requisition.findMany({
      where: { stage: { in: mine.map((b) => b.stage) } },
      include: { category: { select: { name: true } }, department: { select: { name: true } }, stages: { where: { leftAt: null } } },
    })
    return rows.map((r) => ({
      kind: `REQ_${r.stage}`,
      refNo: r.refNo ?? "",
      title: `${r.category.name} ×${r.quantity} · ${r.department.name}`,
      stageLabel: mine.find((b) => b.stage === r.stage)!.label,
      since: (r.stages[0]?.enteredAt ?? r.updatedAt).toISOString(),
      href: `/requisitions/${r.id}`,
    }))
  })

  registerWaitingProvider(async ({ access }) => {
    if (!access.permissions.has("po.manage")) return []
    const failed = await prisma.purchaseOrder.findMany({ where: { status: "APPROVED" }, select: { id: true, poNo: true, approvedAt: true, updatedAt: true } })
    return failed.map((po) => ({
      kind: "PO_SEND_FAILED",
      refNo: po.poNo,
      title: "The PO email did not go out. Retry sending.",
      stageLabel: "PO not sent",
      since: (po.approvedAt ?? po.updatedAt).toISOString(),
      href: `/purchase-orders/${po.id}`,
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
