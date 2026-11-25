import prisma from "../../config/prisma"
import { dhakaDateKey } from "../../core/clock"
import type { JobResult } from "../../core/jobs"
import { emitNotification, sendNotificationEmails, type NotificationInput } from "../../core/notify"
import { holdersOf } from "../../core/permissions.service"
import { getSetting } from "../../core/settings.service"
import { addMonthsDhaka } from "../assets/asset.tag"

const DAY = 86_400_000
/** Whole Dhaka calendar days from `from` to `to` (negative when `to` is earlier). */
export function dhakaDaysBetween(from: Date, to: Date): number {
  const n = (d: Date) => Date.parse(`${dhakaDateKey(d)}T00:00:00Z`) / DAY
  return n(to) - n(from)
}

async function activeWithRoles(roles: string[]): Promise<string[]> {
  const users = await prisma.user.findMany({ where: { isActive: true, role: { in: roles as never } }, select: { id: true } })
  return users.map((u) => u.id)
}

/** Records the reminder rows and the notification in one transaction; rows that already exist mean "already sent". */
async function sendOnce(logs: { kind: string; entityId: string; dueKey: string }[], note: NotificationInput): Promise<boolean> {
  const sent = await prisma.$transaction(async (tx) => {
    const r = await tx.reminderLog.createMany({ data: logs, skipDuplicates: true })
    if (r.count === 0) return null
    return emitNotification(tx, note)
  })
  if (sent) await sendNotificationEmails(sent)
  return !!sent
}

/**
 * Before a warranty ends (default 30 and 7 days; Settings). An item first seen inside a window gets
 * one reminder for the nearest threshold, and the wider ones are marked done with it.
 */
export async function runWarrantyReminders(now = new Date()): Promise<JobResult> {
  const days = [...(await getSetting("warranty.reminderDays"))].sort((a, b) => a - b)
  const to = await activeWithRoles(await getSetting("warranty.recipientRoles"))
  const horizon = new Date(now.getTime() + (days[days.length - 1]! + 1) * DAY)
  const assets = await prisma.asset.findMany({ where: { lifecycle: "ACTIVE", warrantyEnd: { gte: new Date(now.getTime() - DAY), lte: horizon } }, select: { id: true, assetTag: true, name: true, warrantyEnd: true } })
  let n = 0
  for (const a of assets) {
    const left = dhakaDaysBetween(now, a.warrantyEnd!)
    if (left < 0) continue
    const target = days.find((d) => left <= d)
    if (target === undefined) continue
    // The end date is in the key, so a corrected warranty gets its reminders again (P6).
    const logs = days.filter((d) => d >= target).map((d) => ({ kind: "WARRANTY", entityId: a.id, dueKey: `d${d}:${dhakaDateKey(a.warrantyEnd!)}` }))
    const ok = await sendOnce(logs, {
      userIds: to, kind: "WARRANTY_REMINDER", title: `Warranty for ${a.assetTag} ends in ${left} day${left === 1 ? "" : "s"}`,
      body: `${a.name}. Ends ${dhakaDateKey(a.warrantyEnd!)}.`, link: `/assets/${a.id}`, entity: "ASSET", entityId: a.id,
    })
    if (ok) n++
  }
  return { summary: `warranty reminders: ${n} item${n === 1 ? "" : "s"}` }
}

/** Useful life ending within 30 days (D-10: time only, no money). Once per item. */
export async function runUsefulLifeEnding(now = new Date()): Promise<JobResult> {
  const to = await holdersOf("asset.useful_life")
  const assets = await prisma.asset.findMany({ where: { lifecycle: "ACTIVE", purchaseDate: { not: null }, usefulLifeMonths: { not: null } }, select: { id: true, assetTag: true, name: true, purchaseDate: true, usefulLifeMonths: true } })
  let n = 0
  for (const a of assets) {
    const end = addMonthsDhaka(a.purchaseDate!, a.usefulLifeMonths!)
    const left = dhakaDaysBetween(now, end)
    // Within the next 30 days, or ended in the last 30; older ones show on the useful-life report instead (P4 review I-3).
    if (left > 30 || left < -30) continue
    const ok = await sendOnce([{ kind: "USEFUL_LIFE", entityId: a.id, dueKey: "end" }], {
      userIds: to, kind: "USEFUL_LIFE_ENDING", title: `Useful life of ${a.assetTag} ends ${dhakaDateKey(end)}`, body: a.name, link: `/assets/${a.id}`, entity: "ASSET", entityId: a.id,
    })
    if (ok) n++
  }
  return { summary: `useful life ending: ${n} item${n === 1 ? "" : "s"}` }
}

export const STAGE_LABEL: Record<string, string> = {
  DEPT_REVIEW: "Department check", IT_DECISION: "IT decision", QUOTATION: "Quotations", QUOTE_APPROVAL: "Quotation approval",
  PO_DRAFT: "PO draft", PO_APPROVAL: "PO approval", AWAITING_DELIVERY: "Awaiting delivery", QC: "QC", AWAITING_HANDOVER: "Awaiting handover",
}

/** Daily to Management: requisitions with the same holder for more than `tracking.stuckDays`. */
export async function runStuckDigest(now = new Date()): Promise<JobResult> {
  const limit = await getSetting("tracking.stuckDays")
  const entries = await prisma.requisitionStageEntry.findMany({
    where: { leftAt: null, stage: { in: Object.keys(STAGE_LABEL) as never } },
    include: { requisition: { select: { refNo: true, quantity: true, category: { select: { name: true } } } } },
    orderBy: { enteredAt: "asc" },
  })
  const stuck = entries.map((e) => ({ e, days: dhakaDaysBetween(e.enteredAt, now) })).filter((x) => x.days > limit)
  if (stuck.length === 0) return { summary: "stuck digest: 0 stuck" }
  const to = (await prisma.user.findMany({ where: { isActive: true, role: "MANAGEMENT" }, select: { id: true } })).map((u) => u.id)
  await sendOnce([{ kind: "STUCK_DIGEST", entityId: "all", dueKey: dhakaDateKey(now) }], {
    userIds: to, kind: "STUCK_DIGEST", title: `${stuck.length} requisition${stuck.length === 1 ? " is" : "s are"} stuck`,
    body: stuck.map(({ e, days }) => `${e.requisition.refNo ?? "—"} · ${e.requisition.category.name} ×${e.requisition.quantity} · ${STAGE_LABEL[e.stage]} · ${days} days`).join("\n"),
    link: "/tracking",
  })
  return { summary: `stuck digest: ${stuck.length} stuck` }
}

/** ISO week key in Dhaka, e.g. 2026-W49. */
export function isoWeekKey(now: Date): string {
  const d = new Date(`${dhakaDateKey(now)}T00:00:00Z`)
  const day = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - day + 3)
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4))
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / DAY - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`
}

/** Weekly, Sunday 09:00 Dhaka, to Management: counts only, never money (notifications carry no prices). */
export async function runManagementDigest(now = new Date()): Promise<JobResult> {
  const to = (await prisma.user.findMany({ where: { isActive: true, role: "MANAGEMENT" }, select: { id: true } })).map((u) => u.id)
  if (to.length === 0) return { summary: "management digest: nobody to send to" }
  const since = new Date(now.getTime() - 7 * DAY)
  const limit = await getSetting("tracking.stuckDays")
  const [opened, closed, handed, sentPos, warranty, open] = await Promise.all([
    prisma.requisition.count({ where: { submittedAt: { gte: since } } }),
    prisma.requisition.count({ where: { stage: "CLOSED", closedAt: { gte: since } } }),
    prisma.assetAssignment.count({ where: { assignedAt: { gte: since }, issueNote: { not: "go-live import" } } }),
    prisma.purchaseOrder.count({ where: { sentAt: { gte: since } } }),
    prisma.asset.count({ where: { lifecycle: "ACTIVE", warrantyEnd: { gte: now, lte: new Date(now.getTime() + 30 * DAY) } } }),
    prisma.requisitionStageEntry.findMany({ where: { leftAt: null, stage: { in: Object.keys(STAGE_LABEL) as never } }, select: { enteredAt: true } }),
  ])
  const stuck = open.filter((e) => dhakaDaysBetween(e.enteredAt, now) > limit).length
  const body = [
    `Requisitions opened: ${opened}`, `Requisitions completed: ${closed}`, `Stuck more than ${limit} days: ${stuck}`,
    `Items handed over: ${handed}`, `Purchase orders sent: ${sentPos}`, `Warranties ending in 30 days: ${warranty}`,
  ].join("\n")
  const ok = await sendOnce([{ kind: "MANAGEMENT_DIGEST", entityId: "all", dueKey: isoWeekKey(now) }], { userIds: to, kind: "MANAGEMENT_DIGEST", title: `Assets: the week to ${dhakaDateKey(now)}`, body, link: "/tracking" })
  return { summary: ok ? "management digest sent" : "management digest already sent this week" }
}
