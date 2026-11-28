import prisma from "../../config/prisma"
import { STATUS_WHERE } from "../assets/asset.service"

/**
 * The summary cards on each person's home page: a few live counts that fit
 * their role, each linking to where the detail is. Only what their permissions
 * already let them see (an employee gets their own numbers only).
 */
export type CardKey = "users" | "dept_open" | "open_all" | "po_open" | "in_store" | "in_use" | "closed_month" | "vendors" | "my_open" | "my_done" | "with_me"

export interface SummaryCard {
  key: CardKey
  label: string
  value: number
  hint: string
  href: string
}

const ENDED = ["CLOSED", "REJECTED", "CANCELLED"] as const
const MAX = 4

/** Role cards first (most specific to the job), then the person's own. */
const CATALOG: { key: CardKey; needs: (p: Set<string>) => boolean }[] = [
  { key: "users", needs: (p) => p.has("user.manage") },
  { key: "dept_open", needs: (p) => p.has("requisition.dept_review") && !p.has("requisition.view_all") },
  { key: "open_all", needs: (p) => p.has("requisition.view_all") },
  { key: "po_open", needs: (p) => p.has("po.manage") || p.has("po.approve") || p.has("receiving.manage") },
  { key: "in_store", needs: (p) => p.has("asset.view_all") },
  { key: "in_use", needs: (p) => p.has("asset.view_all") },
  { key: "closed_month", needs: (p) => p.has("requisition.view_all") },
  { key: "vendors", needs: (p) => p.has("vendor.view") },
  { key: "my_open", needs: (p) => p.has("requisition.create") },
  { key: "my_done", needs: (p) => p.has("requisition.create") },
  { key: "with_me", needs: (p) => p.has("requisition.create") },
]

export function cardsFor(permissions: Set<string>): CardKey[] {
  const fit = CATALOG.filter((c) => c.needs(permissions)).map((c) => c.key)
  // An employee's three personal cards stay together rather than being cut to fit.
  return fit.length <= MAX ? fit : fit.slice(0, MAX)
}

function monthStart(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1)
}

async function count(key: CardKey, userId: string, now: Date): Promise<Omit<SummaryCard, "key">> {
  switch (key) {
    case "users":
      return { label: "Active users", value: await prisma.user.count({ where: { isActive: true } }), hint: "People who can sign in", href: "/admin/users" }
    case "dept_open": {
      const me = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { departmentId: true } })
      const value = await prisma.requisition.count({ where: { requester: { departmentId: me.departmentId }, stage: { notIn: [...ENDED, "DRAFT"] } } })
      return { label: "Open in my department", value, hint: "Requests not yet finished", href: "/requisitions" }
    }
    case "open_all":
      return { label: "Open requisitions", value: await prisma.requisition.count({ where: { stage: { notIn: [...ENDED, "DRAFT"] } } }), hint: "Across the company", href: "/tracking" }
    case "po_open":
      return { label: "Open purchase orders", value: await prisma.purchaseOrder.count({ where: { status: { in: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "SENT", "PARTIALLY_RECEIVED"] } } }), hint: "Not fully received yet", href: "/purchase-orders" }
    case "in_store":
      return { label: "Items in store", value: await prisma.asset.count({ where: STATUS_WHERE.IN_STORE }), hint: "Ready to hand out", href: "/items?status=IN_STORE" }
    case "in_use":
      return { label: "Items in use", value: await prisma.asset.count({ where: STATUS_WHERE.IN_USE }), hint: "With people now", href: "/items?status=IN_USE" }
    case "closed_month":
      return { label: "Handed over this month", value: await prisma.requisition.count({ where: { stage: "CLOSED", closedAt: { gte: monthStart(now) } } }), hint: "Requests completed", href: "/reports" }
    case "vendors":
      return { label: "Active vendors", value: await prisma.vendor.count({ where: { isActive: true } }), hint: "Who can be quoted", href: "/vendors" }
    case "my_open":
      return { label: "My open requests", value: await prisma.requisition.count({ where: { requesterId: userId, stage: { notIn: [...ENDED] } } }), hint: "Still in progress", href: "/requisitions" }
    case "my_done":
      return { label: "Requests completed", value: await prisma.requisition.count({ where: { requesterId: userId, stage: "CLOSED" } }), hint: "Items you received", href: "/requisitions" }
    case "with_me":
      return { label: "Items with me", value: await prisma.assetAssignment.count({ where: { userId, returnedAt: null } }), hint: "Handed to you", href: "/my-items" }
  }
}

export async function summaryFor(userId: string, permissions: Set<string>, now = new Date()): Promise<SummaryCard[]> {
  return Promise.all(cardsFor(permissions).map(async (key) => ({ key, ...(await count(key, userId, now)) })))
}
