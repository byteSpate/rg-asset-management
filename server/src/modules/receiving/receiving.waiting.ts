import prisma from "../../config/prisma"
import { registerWaitingProvider } from "../dashboard/dashboard.waiting"

/** P3 queues on "Waiting for me": deliveries for the Store, units for QC. */
export function registerReceivingQueues(): void {
  registerWaitingProvider(async ({ access }) => {
    if (!access.permissions.has("receiving.manage")) return []
    const pos = await prisma.purchaseOrder.findMany({
      where: { status: { in: ["SENT", "PARTIALLY_RECEIVED"] } },
      include: { requisition: { select: { refNo: true, quantity: true, category: { select: { name: true } } } } },
    })
    return pos.map((po) => ({
      kind: "PO_RECEIVE",
      refNo: po.poNo,
      title: `${po.requisition.category.name} ×${po.requisition.quantity} · ${po.requisition.refNo ?? ""}`.trim(),
      stageLabel: po.status === "SENT" ? "Receive delivery" : "Receive the rest",
      since: (po.sentAt ?? po.updatedAt).toISOString(),
      href: `/receiving/${po.id}`,
    }))
  })

  registerWaitingProvider(async ({ access }) => {
    if (!access.permissions.has("qc.inspect")) return []
    const units = await prisma.receivedUnit.findMany({
      where: { status: "AWAITING_QC" },
      include: { receipt: { select: { grnNo: true, po: { select: { requisition: { select: { category: { select: { name: true } } } } } } } } },
    })
    return units.map((u) => ({
      kind: "QC_CHECK",
      refNo: u.receipt.grnNo,
      title: `${u.receipt.po.requisition.category.name}${u.serialNumber ? ` · S/N ${u.serialNumber}` : ""}`,
      stageLabel: "QC check",
      since: u.createdAt.toISOString(),
      href: `/qc/${u.id}`,
    }))
  })
}
