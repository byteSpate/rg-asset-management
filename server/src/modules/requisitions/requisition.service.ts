import prisma from "../../config/prisma"
import { writeAudit, type AuditAction } from "../../core/audit"
import { dhakaDateKey } from "../../core/clock"
import { nextNumber } from "../../core/ids"
import { emitNotification, sendNotificationEmails, type NotificationInput } from "../../core/notify"
import { getAccess, holdersOf, type Access } from "../../core/permissions.service"
import { getSetting } from "../../core/settings.service"
import type { Prisma, Requisition, RequisitionStage, Urgency } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { viewLevel } from "./requisition.access"
import { isOpen, ownerMayCancel, publicStatus, transition, type PublicStatus, type ReqAction } from "./requisition.machine"
import {
  calendarDaysBetween,
  HOLDER_LABELS,
  mayDeptDecide,
  toFullView,
  toRequesterView,
  type FullRequisition,
  isMyDeptCheck,
  type LetterSource,
  toLetterSource,
  type RequesterView,
  type RequisitionView,
} from "./requisition.serialize"

export interface DraftInput {
  categoryId: string
  quantity: number
  specification: string
  purpose: string
  urgency?: Urgency
  /** YYYY-MM-DD (Dhaka). */
  neededBy?: string | null
  replacesAssetTag?: string | null
}

export type DraftPatch = Partial<DraftInput>

const include = {
  requester: { select: { id: true, fullName: true, idCode: true, designation: true } },
  department: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, classification: true } },
  stages: { orderBy: { enteredAt: "asc" } },
} satisfies Prisma.RequisitionInclude

export const link = (id: string) => `/requisitions/${id}`

export function requireNote(note: string | undefined, what: string): string {
  const n = note?.trim() ?? ""
  if (n.length < 3) throw new AppError(400, `note: Write ${what} (at least 3 characters).`)
  return n
}

function dateOrNull(v: string | null | undefined): Date | null {
  return v ? new Date(`${v}T00:00:00+06:00`) : null
}

async function loadFull(id: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<FullRequisition | null> {
  return db.requisition.findUnique({ where: { id }, include })
}

async function namesFor(r: FullRequisition): Promise<Map<string, string>> {
  const ids = [...new Set(r.stages.flatMap((s) => [s.actorId, s.holderUserId]).filter((x): x is string => !!x))]
  if (ids.length === 0) return new Map()
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })
  return new Map(users.map((u) => [u.id, u.fullName]))
}

async function present(id: string, viewerId: string): Promise<RequisitionView | RequesterView> {
  const r = await loadFull(id)
  if (!r) throw new AppError(404, "Requisition not found")
  const access = await getAccess(viewerId)
  const level = viewLevel(r, { id: viewerId, departmentId: access.departmentId, permissions: access.permissions })
  if (level === "none") throw new AppError(404, "Requisition not found")
  if (level === "requester") return toRequesterView(r)
  const reserved = await prisma.asset.findMany({ where: { reservedForRequisitionId: id }, select: { id: true, assetTag: true, name: true }, orderBy: { assetTag: "asc" } })
  const po = await prisma.purchaseOrder.findFirst({ where: { requisitionId: id, status: { not: "CANCELLED" } }, select: { id: true, poNo: true, status: true } })
  return toFullView(r, viewerId, access, await namesFor(r), reserved, po)
}

/**
 * Every stage change goes through here: lock the row, re-check the stage,
 * close the open entry, open the next one, write the audit row (02-architecture §4).
 * A second concurrent caller waits on the lock, then finds the stage moved on (409).
 */
export async function moveStage(
  tx: Prisma.TransactionClient,
  id: string,
  action: ReqAction,
  actorId: string,
  opts: {
    note?: string | null
    data?: Prisma.RequisitionUpdateInput
    audit: AuditAction
    holderUserId?: string | null
    /** Re-checks who may act on the LOCKED row; a check made before the lock can be stale. */
    guard?: (locked: Requisition) => void
  }
) {
  await tx.$queryRaw`SELECT id FROM "Requisition" WHERE id = ${id} FOR UPDATE`
  const req = await tx.requisition.findUnique({ where: { id } })
  if (!req) throw new AppError(404, "Requisition not found")
  opts.guard?.(req)
  const t = transition(req.stage, action)
  if (!t) throw new AppError(409, "This requisition has already moved on. Refresh to see where it is now.")
  const now = new Date()
  await tx.requisitionStageEntry.updateMany({
    where: { requisitionId: id, leftAt: null },
    data: { leftAt: now, exitAction: t.exit, actorId, note: opts.note ?? null },
  })
  if (t.holderRole) {
    await tx.requisitionStageEntry.create({
      data: { requisitionId: id, stage: t.to, holderRole: t.holderRole, holderUserId: opts.holderUserId ?? null, enteredAt: now },
    })
  }
  const updated = await tx.requisition.update({
    where: { id },
    data: { ...opts.data, stage: t.to, ...(isOpen(t.to) ? {} : { closedAt: now }) },
  })
  await writeAudit(tx, {
    entity: "REQUISITION", entityId: id, action: opts.audit, changedBy: actorId,
    before: { stage: req.stage }, after: { stage: t.to }, note: opts.note ?? null,
  })
  return { before: req, after: updated, now }
}

export async function sendAll(notes: NotificationInput[]): Promise<void> {
  for (const n of notes) await sendNotificationEmails(n)
}

async function assertActiveCategory(categoryId: string) {
  const c = await prisma.assetCategory.findUnique({ where: { id: categoryId } })
  if (!c || !c.isActive) throw new AppError(400, "categoryId: Pick an item category from the list.")
}

export async function createDraft(requesterId: string, input: DraftInput): Promise<RequisitionView> {
  await assertActiveCategory(input.categoryId)
  const me = await prisma.user.findUniqueOrThrow({ where: { id: requesterId } })
  const r = await prisma.$transaction(async (tx) => {
    const created = await tx.requisition.create({
      data: {
        requesterId, departmentId: me.departmentId, categoryId: input.categoryId, quantity: input.quantity,
        specification: input.specification.trim(), purpose: input.purpose.trim(), urgency: input.urgency ?? "NORMAL",
        neededBy: dateOrNull(input.neededBy), replacesAssetTag: input.replacesAssetTag?.trim() || null, stage: "DRAFT",
      },
    })
    await tx.requisitionStageEntry.create({ data: { requisitionId: created.id, stage: "DRAFT", holderRole: me.role, holderUserId: requesterId, enteredAt: new Date() } })
    await writeAudit(tx, { entity: "REQUISITION", entityId: created.id, action: "CREATE", changedBy: requesterId })
    return created
  })
  return present(r.id, requesterId) as Promise<RequisitionView>
}

async function ownDraft(id: string, actorId: string) {
  const r = await prisma.requisition.findUnique({ where: { id } })
  if (!r || r.requesterId !== actorId) throw new AppError(404, "Requisition not found")
  if (r.stage !== "DRAFT") throw new AppError(409, "This requisition has been submitted and can no longer be edited.")
  return r
}

export async function updateDraft(id: string, actorId: string, patch: DraftPatch): Promise<RequisitionView> {
  await ownDraft(id, actorId)
  if (patch.categoryId) await assertActiveCategory(patch.categoryId)
  await prisma.$transaction(async (tx) => {
    // Conditional on still being this person's DRAFT: a save racing a submit must not change the letter.
    const changed = await tx.requisition.updateMany({
      where: { id, requesterId: actorId, stage: "DRAFT" },
      data: {
        ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
        ...(patch.quantity !== undefined ? { quantity: patch.quantity } : {}),
        ...(patch.specification !== undefined ? { specification: patch.specification.trim() } : {}),
        ...(patch.purpose !== undefined ? { purpose: patch.purpose.trim() } : {}),
        ...(patch.urgency !== undefined ? { urgency: patch.urgency } : {}),
        ...(patch.neededBy !== undefined ? { neededBy: dateOrNull(patch.neededBy) } : {}),
        ...(patch.replacesAssetTag !== undefined ? { replacesAssetTag: patch.replacesAssetTag?.trim() || null } : {}),
      },
    })
    if (changed.count === 0) throw new AppError(409, "This requisition has been submitted and can no longer be edited.")
    await writeAudit(tx, { entity: "REQUISITION", entityId: id, action: "UPDATE", changedBy: actorId })
  })
  return present(id, actorId) as Promise<RequisitionView>
}

/** Department reviewers for a requisition, never the requester; HR reviewers as the fallback (D-05). */
async function reviewersFor(departmentId: string, requesterId: string): Promise<{ ids: string[]; fallback: boolean }> {
  const own = await holdersOf("requisition.dept_review", { departmentId, excludeUserId: requesterId })
  if (own.length > 0) return { ids: own, fallback: false }
  return { ids: await holdersOf("requisition.dept_review_any", { excludeUserId: requesterId }), fallback: true }
}

export async function submit(id: string, actorId: string): Promise<RequisitionView> {
  await ownDraft(id, actorId)
  const me = await prisma.user.findUniqueOrThrow({ where: { id: actorId }, include: { department: true } })
  const reviewers = await reviewersFor(me.departmentId, actorId)
  if (reviewers.ids.length === 0) {
    throw new AppError(409, `No one can check requisitions from ${me.department.name} yet. Ask your System Administrator to set up a department reviewer.`)
  }
  const note = await prisma.$transaction(async (tx) => {
    const refNo = await nextNumber(tx, "REQ")
    await moveStage(tx, id, "submit", actorId, {
      audit: "SUBMIT",
      data: { refNo, submittedAt: new Date(), deptReviewFallback: reviewers.fallback, department: { connect: { id: me.departmentId } } },
    })
    return emitNotification(tx, {
      userIds: reviewers.ids, kind: "REQ_DEPT_REVIEW", title: `${refNo} needs your department check`,
      body: `From ${me.fullName}`, link: link(id), entity: "REQUISITION", entityId: id,
    })
  })
  await sendAll([note])
  return present(id, actorId) as Promise<RequisitionView>
}

async function loadForDecision(id: string) {
  const r = await prisma.requisition.findUnique({ where: { id }, include: { category: true } })
  if (!r) throw new AppError(404, "Requisition not found")
  return r
}

export async function deptDecide(id: string, actorId: string, input: { approve: boolean; note?: string }): Promise<RequisitionView> {
  const r = await loadForDecision(id)
  const access = await getAccess(actorId)
  if (!mayDeptDecide(access, actorId, r)) throw new AppError(403, "Only a department reviewer (not the requester) can check this requisition.")
  const note = input.approve ? input.note?.trim() || null : requireNote(input.note, "the reason for rejecting")
  const deciders = input.approve ? await holdersOf("requisition.it_decide") : []
  const notes = await prisma.$transaction(async (tx) => {
    const { after } = await moveStage(tx, id, input.approve ? "dept_approve" : "dept_reject", actorId, {
      note, audit: input.approve ? "APPROVE" : "REJECT", data: input.approve ? {} : { rejectionReason: note },
    })
    if (input.approve) {
      return [await emitNotification(tx, { userIds: deciders, kind: "REQ_IT_DECISION", title: `${after.refNo} is waiting for the IT decision`, link: link(id), entity: "REQUISITION", entityId: id })]
    }
    return [await emitNotification(tx, { userIds: [r.requesterId], kind: "REQ_REJECTED", title: `${after.refNo} was rejected`, body: note ?? undefined, link: link(id), entity: "REQUISITION", entityId: id })]
  })
  await sendAll(notes)
  return present(id, actorId) as Promise<RequisitionView>
}

export async function itDecide(
  id: string,
  actorId: string,
  input: { decision: "FROM_STORE" | "PURCHASE" | "REJECT"; assetIds?: string[]; note?: string }
): Promise<RequisitionView> {
  const r = await loadForDecision(id)
  const access = await getAccess(actorId)
  if (!access.permissions.has("requisition.it_decide")) throw new AppError(403, "Only the IT Manager can decide this requisition.")

  if (input.decision === "REJECT") {
    const note = requireNote(input.note, "the reason for rejecting")
    const notes = await prisma.$transaction(async (tx) => {
      const { after } = await moveStage(tx, id, "it_reject", actorId, { note, audit: "REJECT", data: { rejectionReason: note } })
      return [await emitNotification(tx, { userIds: [r.requesterId], kind: "REQ_REJECTED", title: `${after.refNo} was rejected`, body: note, link: link(id), entity: "REQUISITION", entityId: id })]
    })
    await sendAll(notes)
    return present(id, actorId) as Promise<RequisitionView>
  }

  const note = input.note?.trim() || null
  if (input.decision === "FROM_STORE") {
    const ids = [...new Set(input.assetIds ?? [])]
    if (ids.length !== r.quantity) throw new AppError(400, `assetIds: Pick exactly ${r.quantity} item${r.quantity === 1 ? "" : "s"} from the store.`)
    const officers = await holdersOf("assignment.manage")
    const notes = await prisma.$transaction(async (tx) => {
      const { after } = await moveStage(tx, id, "it_from_store", actorId, { note, audit: "APPROVE", data: { fulfilment: "FROM_STORE" } })
      const reserved = await tx.asset.updateMany({
        where: { id: { in: ids }, categoryId: r.categoryId, ...FREE_IN_STORE },
        data: { reservedForRequisitionId: id },
      })
      if (reserved.count !== ids.length) {
        throw new AppError(409, "Some of the chosen items are no longer free in the store, or are a different kind of item. Refresh and pick again.")
      }
      await writeAudit(tx, { entity: "REQUISITION", entityId: id, action: "RESERVE", changedBy: actorId, after: { assetIds: ids } })
      return [
        await emitNotification(tx, { userIds: officers, kind: "REQ_HANDOVER_READY", title: `${after.refNo} is ready for handover from the store`, link: link(id), entity: "REQUISITION", entityId: id }),
        await emitNotification(tx, { userIds: [r.requesterId], kind: "REQ_APPROVED", title: `${after.refNo} was approved`, body: "Your requisition is being processed.", link: link(id), entity: "REQUISITION", entityId: id }),
      ]
    })
    await sendAll(notes)
    return present(id, actorId) as Promise<RequisitionView>
  }

  const buyers = await holdersOf("quotation.manage")
  const notes = await prisma.$transaction(async (tx) => {
    const { after } = await moveStage(tx, id, "it_purchase", actorId, { note, audit: "APPROVE", data: { fulfilment: "PURCHASE" } })
    return [
      await emitNotification(tx, { userIds: buyers, kind: "REQ_QUOTATION", title: `${after.refNo} needs quotations`, body: `${r.category.name} ×${r.quantity}`, link: link(id), entity: "REQUISITION", entityId: id }),
      await emitNotification(tx, { userIds: [r.requesterId], kind: "REQ_APPROVED", title: `${after.refNo} was approved`, body: "Your requisition is being processed.", link: link(id), entity: "REQUISITION", entityId: id }),
    ]
  })
  await sendAll(notes)
  return present(id, actorId) as Promise<RequisitionView>
}

/**
 * What cancelling also does, inside the cancel's transaction: release reserved items, cancel an
 * unsent PO, and tell Procurement when the vendor already has one. Shared with the leaver flow (P4).
 */
export async function afterCancel(tx: Prisma.TransactionClient, id: string, actorId: string, buyers: string[]): Promise<NotificationInput[]> {
  const released = await tx.asset.updateMany({ where: { reservedForRequisitionId: id }, data: { reservedForRequisitionId: null } })
  if (released.count > 0) await writeAudit(tx, { entity: "REQUISITION", entityId: id, action: "RELEASE", changedBy: actorId, after: { released: released.count } })
  // An unsent PO is cancelled with it; a sent one stays SENT, because the vendor already has it (P2).
  const unsent = await tx.purchaseOrder.updateMany({ where: { requisitionId: id, status: { in: ["DRAFT", "PENDING_APPROVAL", "APPROVED"] } }, data: { status: "CANCELLED" } })
  if (unsent.count > 0) await writeAudit(tx, { entity: "REQUISITION", entityId: id, action: "CANCEL", changedBy: actorId, note: "Unsent purchase order cancelled" })
  const sentPo = await tx.purchaseOrder.findFirst({ where: { requisitionId: id, status: { in: ["SENT", "PARTIALLY_RECEIVED"] } } })
  const extra: NotificationInput[] = []
  if (sentPo) {
    await writeAudit(tx, { entity: "PO", entityId: sentPo.id, action: "UPDATE", changedBy: actorId, note: "Requisition cancelled after the PO was sent; the vendor already has it" })
    extra.push(await emitNotification(tx, { userIds: buyers, kind: "PO_SENT_REQ_CANCELLED", title: `${sentPo.poNo} was already sent: tell the vendor the requisition is cancelled`, link: `/purchase-orders/${sentPo.id}`, entity: "PO", entityId: sentPo.id }))
  }
  return extra
}

export async function cancel(id: string, actorId: string, note?: string): Promise<RequisitionView | RequesterView> {
  const r = await loadForDecision(id)
  const access = await getAccess(actorId)
  const level = viewLevel(r, { id: actorId, departmentId: access.departmentId, permissions: access.permissions })
  if (level === "none") throw new AppError(404, "Requisition not found")
  const isManager = access.permissions.has("requisition.it_decide")
  // Decided on the locked row: the stage may have moved while this call waited (review, P1).
  const decide = (locked: Pick<Requisition, "requesterId" | "stage">) => {
    if (!isOpen(locked.stage)) throw new AppError(409, "This requisition is already finished.")
    const own = locked.requesterId === actorId && ownerMayCancel(locked.stage)
    if (own) return { own: true, reason: note?.trim() || null }
    if (isManager && locked.stage !== "DRAFT") return { own: false, reason: requireNote(note, "the reason for cancelling") }
    throw new AppError(403, "After the IT decision, only the IT Manager can cancel this requisition.")
  }
  let mode = decide(r)
  const buyers = await holdersOf("po.manage")
  const notes = await prisma.$transaction(async (tx) => {
    const { after } = await moveStage(tx, id, "cancel", actorId, {
      audit: "CANCEL",
      guard: (locked) => { mode = decide(locked) },
      get note() { return mode.reason },
    })
    const extra = await afterCancel(tx, id, actorId, buyers)
    if (mode.own || !after.refNo) return extra
    return [...extra, await emitNotification(tx, { userIds: [r.requesterId], kind: "REQ_CANCELLED", title: `${after.refNo} was cancelled`, body: mode.reason ?? undefined, link: link(id), entity: "REQUISITION", entityId: id })]
  })
  await sendAll(notes)
  return present(id, actorId)
}

export function getRequisition(id: string, viewerId: string): Promise<RequisitionView | RequesterView> {
  return present(id, viewerId)
}

export interface ListRow {
  id: string
  refNo: string | null
  item: string
  department: string
  requester: string
  /** Null when the viewer only gets the requester view. */
  stage: RequisitionStage | null
  publicStatus: PublicStatus
  urgency: Urgency
  holderSince: string | null
  daysWithHolder: number | null
  waitingForMe: boolean
}

export type ListScope = "mine" | "dept_review" | "it_decision" | "buying" | "all"

function whereFor(scope: ListScope, viewerId: string, access: Access): Prisma.RequisitionWhereInput {
  const p = access.permissions
  switch (scope) {
    case "mine":
      return { requesterId: viewerId }
    case "dept_review": {
      // Own department, plus (for HR) only the checks that were routed to HR (D-05).
      const or: Prisma.RequisitionWhereInput[] = []
      if (p.has("requisition.dept_review")) or.push({ departmentId: access.departmentId })
      if (p.has("requisition.dept_review_any")) or.push({ deptReviewFallback: true })
      if (or.length === 0) throw new AppError(403, "You don't check department requisitions.")
      return { stage: "DEPT_REVIEW", requesterId: { not: viewerId }, OR: or }
    }
    case "it_decision":
      if (!p.has("requisition.it_decide")) throw new AppError(403, "Only the IT Manager decides requisitions.")
      return { stage: "IT_DECISION" }
    case "buying": {
      // Buying staff: requisitions in the stages they work (P2).
      const stages: RequisitionStage[] = []
      if (p.has("quotation.manage")) stages.push("QUOTATION")
      if (p.has("quotation.approve")) stages.push("QUOTE_APPROVAL")
      if (p.has("po.manage")) stages.push("PO_DRAFT")
      if (p.has("po.approve")) stages.push("PO_APPROVAL")
      if (stages.length === 0) throw new AppError(403, "You don't work on buying.")
      return { stage: { in: stages } }
    }
    case "all":
      if (!p.has("requisition.view_all")) throw new AppError(403, "You can't see every requisition.")
      return { stage: { not: "DRAFT" } }
  }
}

export async function listRequisitions(viewerId: string, filter: { scope: ListScope; stage?: RequisitionStage; q?: string }): Promise<ListRow[]> {
  const access = await getAccess(viewerId)
  const q = filter.q?.trim()
  const where: Prisma.RequisitionWhereInput = {
    AND: [
      whereFor(filter.scope, viewerId, access),
      filter.stage ? { stage: filter.stage } : {},
      q ? { OR: [{ refNo: { contains: q, mode: "insensitive" } }, { specification: { contains: q, mode: "insensitive" } }, { requester: { fullName: { contains: q, mode: "insensitive" } } }] } : {},
    ],
  }
  const rows = await prisma.requisition.findMany({
    where,
    include: { requester: { select: { fullName: true } }, department: { select: { name: true } }, category: { select: { name: true } }, stages: { where: { leftAt: null } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  })
  const now = new Date()
  const out = rows.map((r): ListRow => {
    const level = viewLevel(r, { id: viewerId, departmentId: access.departmentId, permissions: access.permissions })
    const open = r.stages[0]
    const full = level === "full"
    const p = access.permissions
    const waitingForMe =
      (r.stage === "DEPT_REVIEW" && isMyDeptCheck(access, viewerId, r)) ||
      (r.stage === "IT_DECISION" && p.has("requisition.it_decide")) ||
      (r.stage === "QUOTATION" && p.has("quotation.manage")) ||
      (r.stage === "QUOTE_APPROVAL" && p.has("quotation.approve")) ||
      (r.stage === "PO_DRAFT" && p.has("po.manage")) ||
      (r.stage === "PO_APPROVAL" && p.has("po.approve"))
    return {
      id: r.id, refNo: r.refNo, item: `${r.category.name} ×${r.quantity}`, department: r.department.name, requester: r.requester.fullName,
      stage: full ? r.stage : null, publicStatus: publicStatus(r.stage), urgency: r.urgency,
      holderSince: full && open ? open.enteredAt.toISOString() : null,
      daysWithHolder: full && open ? calendarDaysBetween(open.enteredAt, now) : null,
      waitingForMe,
    }
  })
  // Queues read oldest first (the person acts on what has waited longest).
  if (filter.scope === "dept_review" || filter.scope === "it_decision" || filter.scope === "buying") out.sort((a, b) => (a.holderSince ?? "").localeCompare(b.holderSince ?? ""))
  return out
}

export interface TrackingRow {
  id: string
  refNo: string | null
  item: string
  department: string
  stage: RequisitionStage
  holder: string
  daysWithHolder: number
  totalDays: number
  stuck: boolean
}

/** Management's board: every open, submitted requisition, longest-waiting first (01-product-design §7, D-23). */
export async function trackingBoard(now: Date = new Date()): Promise<TrackingRow[]> {
  const stuckDays = await getSetting("tracking.stuckDays")
  const rows = await prisma.requisition.findMany({
    where: { stage: { notIn: ["DRAFT", "CLOSED", "REJECTED", "CANCELLED"] } },
    include: { department: { select: { name: true } }, category: { select: { name: true } }, stages: { where: { leftAt: null } } },
  })
  return rows
    .map((r): TrackingRow => {
      const open = r.stages[0]
      const days = open ? calendarDaysBetween(open.enteredAt, now) : 0
      return {
        id: r.id, refNo: r.refNo, item: `${r.category.name} ×${r.quantity}`, department: r.department.name, stage: r.stage,
        holder: open ? HOLDER_LABELS[open.holderRole] : "—",
        daysWithHolder: days,
        totalDays: r.submittedAt ? calendarDaysBetween(r.submittedAt, now) : 0,
        stuck: days > stuckDays,
      }
    })
    .sort((a, b) => b.daysWithHolder - a.daysWithHolder)
}

/** In the store and free: active, not reserved, nobody holds it, not waiting for its check (P4). */
export const FREE_IN_STORE = { lifecycle: "ACTIVE", reservedForRequisitionId: null, needsCheck: false, needsRecheck: false, assignments: { none: { returnedAt: null } } } satisfies Prisma.AssetWhereInput

/** In-store units the IT Manager can reserve (D-09). */
export async function availableAssets(categoryId: string) {
  return prisma.asset.findMany({
    where: { categoryId, ...FREE_IN_STORE },
    select: { id: true, assetTag: true, name: true, serialNumber: true },
    orderBy: { assetTag: "asc" },
  })
}

/**
 * The letter PDF. A requester-level viewer gets the letter with the trail's
 * steps and dates but no names or notes (SRS §4): never a full view (review, P1).
 */
export async function letterSource(id: string, viewerId: string): Promise<LetterSource> {
  const r = await loadFull(id)
  if (!r) throw new AppError(404, "Requisition not found")
  const access = await getAccess(viewerId)
  const level = viewLevel(r, { id: viewerId, departmentId: access.departmentId, permissions: access.permissions })
  if (level === "none") throw new AppError(404, "Requisition not found")
  if (!r.refNo) throw new AppError(409, "A draft has no letter yet. Submit it first.")
  return toLetterSource(r, level === "full" ? await namesFor(r) : null)
}

export { dhakaDateKey }
