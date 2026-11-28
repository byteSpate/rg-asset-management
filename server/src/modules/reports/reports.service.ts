import prisma from "../../config/prisma"
import { dhakaDateKey } from "../../core/clock"
import type { PermissionKey } from "../../core/permissions"
import { getAccess, type Access } from "../../core/permissions.service"
import type { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { assetStatus, type AssetStatus } from "../assets/asset.serialize"
import { addMonthsDhaka } from "../assets/asset.tag"
import { dhakaDaysBetween } from "../reminders/reminders"

export type CellKind = "text" | "int" | "money" | "date"
export interface Column {
  key: string
  label: string
  kind: CellKind
}
export type Cell = string | number | null
export interface ReportTable {
  key: ReportKey | "vendors"
  title: string
  /** The filters in words, printed under the title. */
  subtitle: string
  columns: Column[]
  rows: Record<string, Cell>[]
  totals?: Record<string, Cell>
}

/**
 * Each unit's very first inspection, when that falls in [gte, lt). A later re-check (D-28) of a unit
 * inspected before the window is never counted as a first inspection (P5 review I1).
 */
export async function firstInspections(gte: Date, lt: Date) {
  const inWindow = await prisma.qcInspection.findMany({ where: { inspectedAt: { gte, lt } }, select: { unitId: true } })
  const unitIds = [...new Set(inWindow.map((i) => i.unitId))]
  const all = await prisma.qcInspection.findMany({
    where: { unitId: { in: unitIds } }, orderBy: [{ inspectedAt: "asc" }, { id: "asc" }],
    include: { unit: { select: { receipt: { select: { po: { select: { vendorName: true, vendor: { select: { name: true } } } } } } } } },
  })
  const first = new Map<string, (typeof all)[number]>()
  for (const i of all) if (!first.has(i.unitId)) first.set(i.unitId, i)
  return [...first.values()].filter((i) => i.inspectedAt >= gte && i.inspectedAt < lt)
}

export const REPORT_KEYS = ["register", "holders", "ageing", "warranty", "useful-life", "purchases", "qc", "pilot"] as const
export type ReportKey = (typeof REPORT_KEYS)[number]

export interface ReportFilters {
  categoryId?: string
  status?: AssetStatus
  departmentId?: string
  holderId?: string
  days?: number
  /** YYYY-MM-DD, Dhaka */
  from?: string
  to?: string
}

const STATUS_LABEL: Record<AssetStatus, string> = { IN_STORE: "In store", RESERVED: "Reserved", IN_USE: "In use", RETIRED: "Retired" }
export const STAGE_LABEL: Record<string, string> = {
  DRAFT: "Draft", DEPT_REVIEW: "Department check", IT_DECISION: "IT decision", QUOTATION: "Quotations", QUOTE_APPROVAL: "Quotation approval",
  PO_DRAFT: "PO draft", PO_APPROVAL: "PO approval", AWAITING_DELIVERY: "Awaiting delivery", QC: "QC", AWAITING_HANDOVER: "Ready for handover",
}
const ROLE_LABEL: Record<string, string> = {
  DEPT_REVIEWER: "Department reviewer", IT_MANAGER: "IT Manager", IT_OFFICER: "IT Officer", PROCUREMENT: "Procurement", STORE: "Store", QC: "QC", EMPLOYEE: "Requester",
}
const ymd = (d: Date | null | undefined) => (d ? dhakaDateKey(d) : null)
const dhakaStart = (s: string) => new Date(`${s}T00:00:00+06:00`)
const money = (d: Prisma.Decimal | null | undefined) => (d == null ? null : Number(d.toFixed(2)))

function col(key: string, label: string, kind: CellKind = "text"): Column {
  return { key, label, kind }
}

/** Date range in words and as a where-clause; default the last 90 days. */
function range(f: ReportFilters, now: Date): { gte: Date; lt: Date; words: string } {
  const to = f.to ?? dhakaDateKey(now)
  const from = f.from ?? dhakaDateKey(new Date(now.getTime() - 89 * 86_400_000))
  return { gte: dhakaStart(from), lt: new Date(dhakaStart(to).getTime() + 86_400_000), words: `${from} to ${to}` }
}

async function register(f: ReportFilters, a: Access): Promise<ReportTable> {
  const where: Prisma.AssetWhereInput = {
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.departmentId || f.holderId ? { assignments: { some: { returnedAt: null, ...(f.holderId ? { userId: f.holderId } : {}), ...(f.departmentId ? { user: { departmentId: f.departmentId } } : {}) } } } : {}),
  }
  const assets = await prisma.asset.findMany({
    where, orderBy: { assetTag: "asc" },
    include: { category: { select: { name: true } }, vendor: { select: { name: true } }, assignments: { where: { returnedAt: null }, include: { user: { select: { fullName: true, idCode: true, department: { select: { name: true } } } } } } },
  })
  const price = a.permissions.has("price.view")
  const vendor = a.permissions.has("vendor.view")
  const rows = assets
    .map((x) => ({ x, status: assetStatus(x, x.assignments.length > 0), holder: x.assignments[0]?.user }))
    .filter((r) => !f.status || r.status === f.status)
    .map(({ x, status, holder }) => ({
      tag: x.assetTag, name: x.name, category: x.category.name, serial: x.serialNumber, status: STATUS_LABEL[status],
      holder: holder ? `${holder.fullName} (${holder.idCode})` : null, department: holder?.department.name ?? null, location: x.location,
      purchased: ymd(x.purchaseDate), warrantyEnds: ymd(x.warrantyEnd),
      ...(price ? { cost: money(x.purchaseCost) } : {}), ...(vendor ? { vendor: x.vendor?.name ?? null } : {}),
    }))
  const columns = [col("tag", "Asset Tag"), col("name", "Item"), col("category", "Category"), col("serial", "Serial no."), col("status", "Status"), col("holder", "Held by"), col("department", "Department"), col("location", "Location"), col("purchased", "Purchased", "date"), col("warrantyEnds", "Warranty ends", "date")]
  if (price) columns.push(col("cost", "Cost (BDT)", "money"))
  if (vendor) columns.push(col("vendor", "Vendor"))
  return { key: "register", title: "Asset register", subtitle: f.status ? `Status: ${STATUS_LABEL[f.status]}` : "All items", columns, rows, totals: price ? { cost: rows.reduce((s, r) => s + ((r as { cost?: number | null }).cost ?? 0), 0) } : undefined }
}

async function holders(f: ReportFilters): Promise<ReportTable> {
  const rows = await prisma.assetAssignment.findMany({
    where: { returnedAt: null, ...(f.holderId ? { userId: f.holderId } : {}), ...(f.departmentId ? { user: { departmentId: f.departmentId } } : {}) },
    include: { user: { select: { fullName: true, idCode: true, department: { select: { name: true } } } }, asset: { select: { assetTag: true, name: true, serialNumber: true } } },
    orderBy: [{ user: { fullName: "asc" } }, { assignedAt: "asc" }],
  })
  return {
    key: "holders", title: "Who has what", subtitle: "Items currently with each person",
    columns: [col("holder", "Person"), col("idCode", "ID Code"), col("department", "Department"), col("tag", "Asset Tag"), col("item", "Item"), col("serial", "Serial no."), col("since", "Since", "date"), col("acknowledged", "Confirmed")],
    rows: rows.map((r) => ({ holder: r.user.fullName, idCode: r.user.idCode, department: r.user.department.name, tag: r.asset.assetTag, item: r.asset.name, serial: r.asset.serialNumber, since: ymd(r.assignedAt), acknowledged: r.acknowledgedAt ? "Yes" : "No" })),
  }
}

async function ageing(_f: ReportFilters, now: Date): Promise<ReportTable> {
  const open = await prisma.requisitionStageEntry.findMany({
    where: { leftAt: null, stage: { in: Object.keys(STAGE_LABEL).filter((s) => s !== "DRAFT") as never } },
    include: { requisition: { select: { refNo: true, quantity: true, submittedAt: true, category: { select: { name: true } }, department: { select: { name: true } }, requester: { select: { fullName: true } } } } },
  })
  const rows = open
    .map((e) => ({
      ref: e.requisition.refNo, item: `${e.requisition.category.name} ×${e.requisition.quantity}`, department: e.requisition.department.name, requester: e.requisition.requester.fullName,
      stage: STAGE_LABEL[e.stage]!, holder: ROLE_LABEL[e.holderRole] ?? e.holderRole, daysAtStage: dhakaDaysBetween(e.enteredAt, now),
      daysOpen: e.requisition.submittedAt ? dhakaDaysBetween(e.requisition.submittedAt, now) : null,
    }))
    .sort((a, b) => b.daysAtStage - a.daysAtStage)
  return {
    key: "ageing", title: "Requisition tracking and ageing", subtitle: "Open requisitions, longest wait first",
    columns: [col("ref", "Requisition"), col("item", "Item"), col("department", "Department"), col("requester", "Requester"), col("stage", "Stage"), col("holder", "With"), col("daysAtStage", "Days at this stage", "int"), col("daysOpen", "Days since submitted", "int")],
    rows,
  }
}

async function warranty(f: ReportFilters, now: Date): Promise<ReportTable> {
  const days = [30, 60, 90].includes(f.days ?? 30) ? f.days ?? 30 : 30
  const assets = await prisma.asset.findMany({
    where: { lifecycle: "ACTIVE", warrantyEnd: { gte: dhakaStart(dhakaDateKey(now)), lt: new Date(dhakaStart(dhakaDateKey(now)).getTime() + (days + 1) * 86_400_000) } },
    include: { assignments: { where: { returnedAt: null }, include: { user: { select: { fullName: true } } } } }, orderBy: { warrantyEnd: "asc" },
  })
  return {
    key: "warranty", title: "Warranty expiring", subtitle: `Next ${days} days`,
    columns: [col("tag", "Asset Tag"), col("item", "Item"), col("holder", "Held by"), col("ends", "Warranty ends", "date"), col("daysLeft", "Days left", "int")],
    rows: assets.map((x) => ({ tag: x.assetTag, item: x.name, holder: x.assignments[0]?.user.fullName ?? null, ends: ymd(x.warrantyEnd), daysLeft: dhakaDaysBetween(now, x.warrantyEnd!) })),
  }
}

async function usefulLife(f: ReportFilters, now: Date): Promise<ReportTable> {
  const days = f.days && f.days > 0 && f.days <= 730 ? f.days : 90
  const assets = await prisma.asset.findMany({ where: { lifecycle: "ACTIVE", purchaseDate: { not: null }, usefulLifeMonths: { not: null } }, orderBy: { assetTag: "asc" } })
  const rows = assets
    .map((x) => { const end = addMonthsDhaka(x.purchaseDate!, x.usefulLifeMonths!); return { x, end, left: dhakaDaysBetween(now, end) } })
    .filter((r) => r.left <= days)
    .sort((a, b) => a.left - b.left)
    .map(({ x, end, left }) => ({ tag: x.assetTag, item: x.name, purchased: ymd(x.purchaseDate), months: x.usefulLifeMonths, ends: ymd(end), daysLeft: left, confirmed: x.usefulLifeConfirmedAt ? "Yes" : "No" }))
  return {
    key: "useful-life", title: "Useful life ending", subtitle: `Ending within ${days} days, or already ended`,
    columns: [col("tag", "Asset Tag"), col("item", "Item"), col("purchased", "Purchased", "date"), col("months", "Useful life (months)", "int"), col("ends", "Ends", "date"), col("daysLeft", "Days left", "int"), col("confirmed", "Confirmed by IT Manager")],
    rows,
  }
}

async function purchases(f: ReportFilters, now: Date): Promise<ReportTable> {
  const r = range(f, now)
  const pos = await prisma.purchaseOrder.findMany({ where: { status: { in: ["SENT", "PARTIALLY_RECEIVED", "RECEIVED"] }, sentAt: { gte: r.gte, lt: r.lt } }, include: { vendor: { select: { name: true } } } })
  const by = new Map<string, { vendor: string; orders: number; total: number }>()
  for (const po of pos) {
    const name = po.vendorName ?? po.vendor.name
    const row = by.get(name) ?? { vendor: name, orders: 0, total: 0 }
    row.orders += 1
    row.total = Math.round((row.total + Number(po.total)) * 100) / 100
    by.set(name, row)
  }
  const rows = [...by.values()].sort((a, b) => b.total - a.total)
  return {
    key: "purchases", title: "Purchases by vendor", subtitle: `POs sent ${r.words}`,
    columns: [col("vendor", "Vendor"), col("orders", "Purchase orders", "int"), col("total", "Total (BDT)", "money")],
    rows, totals: { orders: rows.reduce((s, x) => s + x.orders, 0), total: Math.round(rows.reduce((s, x) => s + x.total, 0) * 100) / 100 },
  }
}

async function qc(f: ReportFilters, now: Date): Promise<ReportTable> {
  const r = range(f, now)
  const first = await firstInspections(r.gte, r.lt)
  const by = new Map<string, { vendor: string; passed: number; failed: number }>()
  for (const i of first) {
    const name = i.unit.receipt.po.vendorName ?? i.unit.receipt.po.vendor.name
    const row = by.get(name) ?? { vendor: name, passed: 0, failed: 0 }
    if (i.result === "PASS") row.passed += 1
    else row.failed += 1
    by.set(name, row)
  }
  return {
    key: "qc", title: "QC results by vendor", subtitle: `First inspections ${r.words}`,
    columns: [col("vendor", "Vendor"), col("passed", "Passed", "int"), col("failed", "Failed", "int"), col("passRate", "Pass rate")],
    rows: [...by.values()].map((x) => ({ ...x, passRate: `${Math.round((100 * x.passed) / (x.passed + x.failed))}%` })),
  }
}

/**
 * How the pilot is judged (05 §5), from the data itself. OCR accuracy scores each field the scanner
 * filled (invoice no., date, total, and each serial) against what the Store saved.
 */
async function pilot(f: ReportFilters, now: Date): Promise<ReportTable> {
  const r = range({ from: f.from ?? "2000-01-01", to: f.to }, now)
  const [submitted, closed, openNow, withHolder, untagged, sends, grns] = await Promise.all([
    prisma.requisition.count({ where: { submittedAt: { gte: r.gte, lt: r.lt } } }),
    prisma.requisition.count({ where: { stage: "CLOSED", closedAt: { gte: r.gte, lt: r.lt } } }),
    prisma.requisition.count({ where: { stage: { notIn: ["DRAFT", "CLOSED", "REJECTED", "CANCELLED"] } } }),
    prisma.requisition.count({ where: { stage: { notIn: ["DRAFT", "CLOSED", "REJECTED", "CANCELLED"] }, stages: { some: { leftAt: null } } } }),
    // Rule 6/7: an item handed over must exist as a tagged item that passed QC or came from the go-live import.
    prisma.assetAssignment.count({ where: { asset: { source: "QC_PASSED", receivedUnit: { is: { status: { not: "PASSED" } } } } } }),
    prisma.poDispatch.groupBy({ by: ["poId"], where: { kind: "SEND", status: { not: "FAILED" } }, _count: { _all: true } }),
    prisma.goodsReceipt.findMany({ where: { ocrResultId: { not: null }, receivedAt: { gte: r.gte, lt: r.lt } }, include: { ocrResult: true, units: { select: { serialNumber: true } } } }),
  ])
  let right = 0
  let tried = 0
  for (const g of grns) {
    const x = (g.ocrResult!.extracted ?? {}) as { invoiceNo?: string; invoiceDate?: string; total?: number; serials?: string[] }
    // Every field the invoice had counts, read or not: a field the Store typed by hand is a miss (05 §5, P6 review).
    const score = (ok: boolean) => { tried++; if (ok) right++ }
    if (x.invoiceNo || g.invoiceNo) score(!!x.invoiceNo && x.invoiceNo.trim().toUpperCase() === (g.invoiceNo ?? "").trim().toUpperCase())
    if (x.invoiceDate || g.invoiceDate) score(!!x.invoiceDate && x.invoiceDate === ymd(g.invoiceDate))
    if (x.total != null || g.invoiceTotal != null) score(x.total != null && g.invoiceTotal != null && Math.abs(Number(g.invoiceTotal) - x.total) < 0.005)
    const saved = new Set(g.units.map((u) => (u.serialNumber ?? "").trim().toUpperCase()).filter(Boolean))
    const read = [...new Set((x.serials ?? []).map((s) => s.trim().toUpperCase()))]
    const hits = read.filter((s) => saved.has(s)).length
    tried += Math.max(saved.size, read.length)
    right += hits
  }
  const pct = (a: number, b: number) => (b === 0 ? "—" : `${a} of ${b} (${Math.round((100 * a) / b)}%)`)
  const rows: Record<string, Cell>[] = [
    { key: "submitted", measure: "Requisitions submitted in the app", target: "≥ 90% of all requisitions", value: submitted },
    { key: "closed", measure: "Requisitions completed", target: "—", value: closed },
    { key: "holderVisible", measure: "Open requisitions with a current holder and days waiting", target: "100%", value: pct(withHolder, openNow) },
    { key: "untaggedHandovers", measure: "Items handed over without passing QC or without a tag (also blocked by the database)", target: "0", value: untagged },
    { key: "ocrFields", measure: "Invoice fields the scanner read correctly", target: "≥ 60%", value: pct(right, tried) },
    { key: "doubleSentPos", measure: "Purchase orders emailed more than once without a deliberate resend", target: "0", value: sends.filter((x) => x._count._all > 1).length },
  ]
  return {
    key: "pilot", title: "Pilot measures", subtitle: `From the data, ${r.words}. "An employee seeing a price" is enforced by the server and checked by the permission sweep.`,
    columns: [col("measure", "Measure"), col("target", "Target"), col("value", "Now")], rows,
  }
}

const NEEDS: Partial<Record<ReportKey, PermissionKey[]>> = { purchases: ["report.purchase", "price.view"] }

/** Any report, shaped for the viewer (D-20). report.view for all; purchases also needs report.purchase and price.view. */
export async function runReport(key: ReportKey, f: ReportFilters, viewerId: string, now = new Date()): Promise<ReportTable> {
  const access = await getAccess(viewerId)
  const need: PermissionKey[] = ["report.view", ...(NEEDS[key] ?? [])]
  if (!need.every((k) => access.permissions.has(k))) throw new AppError(403, "You can't see this report.")
  switch (key) {
    case "register": return register(f, access)
    case "holders": return holders(f)
    case "ageing": return ageing(f, now)
    case "warranty": return warranty(f, now)
    case "useful-life": return usefulLife(f, now)
    case "purchases": return purchases(f, now)
    case "qc": return qc(f, now)
    case "pilot": return pilot(f, now)
  }
}
