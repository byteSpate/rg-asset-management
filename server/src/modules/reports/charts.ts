import prisma from "../../config/prisma"
import { getAccess } from "../../core/permissions.service"
import { AppError } from "../../middleware/errorHandler"
import { dhakaDaysBetween } from "../reminders/reminders"
import { STAGE_LABEL } from "./reports.service"

export interface DashboardCharts {
  /** Average days spent at each stage, over stage entries that ended in the last 90 days. */
  daysPerStage: { stage: string; days: number; count: number }[]
  qcByVendor: { vendor: string; passed: number; failed: number }[]
  /** Warranties ending, per month, for the next 6 months. */
  warrantiesByMonth: { month: string; count: number }[]
  /** price.view only (D-20). */
  purchasesByVendor?: { vendor: string; total: number }[]
}

const ORDER = Object.keys(STAGE_LABEL)

export async function dashboardCharts(viewerId: string, now = new Date()): Promise<DashboardCharts> {
  const access = await getAccess(viewerId)
  if (!access.permissions.has("report.view")) throw new AppError(403, "You can't see the dashboard charts.")
  const since = new Date(now.getTime() - 90 * 86_400_000)
  const [entries, inspections, warranties] = await Promise.all([
    prisma.requisitionStageEntry.findMany({ where: { leftAt: { gte: since }, stage: { in: ORDER as never } }, select: { stage: true, enteredAt: true, leftAt: true } }),
    prisma.qcInspection.findMany({ where: { inspectedAt: { gte: since } }, orderBy: { inspectedAt: "asc" }, select: { unitId: true, result: true, unit: { select: { receipt: { select: { po: { select: { vendorName: true, vendor: { select: { name: true } } } } } } } } } }),
    prisma.asset.findMany({ where: { lifecycle: "ACTIVE", warrantyEnd: { gte: now, lt: new Date(now.getTime() + 183 * 86_400_000) } }, select: { warrantyEnd: true } }),
  ])
  const stage = new Map<string, { total: number; count: number }>()
  for (const e of entries) {
    const s = stage.get(e.stage) ?? { total: 0, count: 0 }
    s.total += dhakaDaysBetween(e.enteredAt, e.leftAt!)
    s.count += 1
    stage.set(e.stage, s)
  }
  const daysPerStage = ORDER.filter((s) => stage.has(s)).map((s) => ({ stage: STAGE_LABEL[s]!, days: Math.round((stage.get(s)!.total / stage.get(s)!.count) * 10) / 10, count: stage.get(s)!.count }))
  const seen = new Set<string>()
  const qc = new Map<string, { vendor: string; passed: number; failed: number }>()
  for (const i of inspections) {
    if (seen.has(i.unitId)) continue
    seen.add(i.unitId)
    const name = i.unit.receipt.po.vendorName ?? i.unit.receipt.po.vendor.name
    const row = qc.get(name) ?? { vendor: name, passed: 0, failed: 0 }
    if (i.result === "PASS") row.passed++
    else row.failed++
    qc.set(name, row)
  }
  const months = new Map<string, number>()
  for (let i = 0; i < 6; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1))
    months.set(d.toISOString().slice(0, 7), 0)
  }
  for (const w of warranties) {
    const m = new Date(w.warrantyEnd!.getTime() + 6 * 3600_000).toISOString().slice(0, 7)
    if (months.has(m)) months.set(m, months.get(m)! + 1)
  }
  const out: DashboardCharts = { daysPerStage, qcByVendor: [...qc.values()], warrantiesByMonth: [...months].map(([month, count]) => ({ month, count })) }
  if (access.permissions.has("price.view")) {
    const pos = await prisma.purchaseOrder.findMany({ where: { status: { in: ["SENT", "PARTIALLY_RECEIVED", "RECEIVED"] }, sentAt: { gte: since } }, select: { total: true, vendorName: true, vendor: { select: { name: true } } } })
    const by = new Map<string, number>()
    for (const p of pos) { const n = p.vendorName ?? p.vendor.name; by.set(n, Math.round(((by.get(n) ?? 0) + Number(p.total)) * 100) / 100) }
    out.purchasesByVendor = [...by].map(([vendor, total]) => ({ vendor, total })).sort((a, b) => b.total - a.total)
  }
  return out
}
