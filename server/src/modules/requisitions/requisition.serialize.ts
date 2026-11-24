import { dhakaDateKey } from "../../core/clock"
import type { Access } from "../../core/permissions.service"
import type { AssetCategory, Department, Requisition, RequisitionStageEntry, Role, User } from "../../generated/prisma/client"
import { isOpen, ownerMayCancel, publicStatus, type PublicStatus } from "./requisition.machine"

/** Who a queue is, in words (tracking board "With" column). */
export const HOLDER_LABELS: Record<Role, string> = {
  EMPLOYEE: "Requester",
  DEPT_REVIEWER: "Department reviewer",
  IT_MANAGER: "IT Manager",
  IT_OFFICER: "IT Officer",
  PROCUREMENT: "Procurement",
  STORE: "Store",
  QC: "QC/QA",
  FINANCE: "Finance",
  MANAGEMENT: "Management",
  SYS_ADMIN: "System Administrator",
}

export type FullRequisition = Requisition & {
  requester: Pick<User, "id" | "fullName" | "idCode" | "designation">
  department: Pick<Department, "id" | "name">
  category: Pick<AssetCategory, "id" | "name" | "classification">
  stages: RequisitionStageEntry[]
}

export interface StageView {
  stage: string
  holderRole: Role
  holderLabel: string
  holderUserId: string | null
  enteredAt: string
  leftAt: string | null
  exitAction: string | null
  actorName: string | null
  note: string | null
}

export interface Can {
  edit: boolean
  submit: boolean
  deptDecide: boolean
  itDecide: boolean
  cancel: boolean
  /** Cancel needs a reason (any cancel after the IT decision). */
  cancelNeedsNote: boolean
  /** P2 buying */
  manageQuotes: boolean
  approveQuote: boolean
  managePo: boolean
  approvePo: boolean
}

export interface RequisitionView {
  id: string
  refNo: string | null
  stage: string
  publicStatus: PublicStatus
  fulfilment: string | null
  quantity: number
  specification: string
  purpose: string
  urgency: string
  neededBy: string | null
  replacesAssetTag: string | null
  rejectionReason: string | null
  letterVersion: number
  submittedAt: string | null
  closedAt: string | null
  createdAt: string
  requester: { id: string; fullName: string; idCode: string; designation: string | null }
  department: { id: string; name: string }
  category: { id: string; name: string; classification: string }
  stages: StageView[]
  currentHolderSince: string | null
  reservedAssets: { id: string; assetTag: string; name: string }[]
  /** The open (non-cancelled) PO, by number only; amounts live on the PO screen (price.view). */
  purchaseOrder: { id: string; poNo: string; status: string } | null
  can: Can
}

/** The only shape a requester gets once the IT Manager has decided (SRS §4). */
export interface RequesterView {
  id: string
  refNo: string | null
  category: { name: string }
  quantity: number
  specification: string
  purpose: string
  urgency: string
  neededBy: string | null
  submittedAt: string | null
  publicStatus: PublicStatus
  rejectionReason: string | null
  can: { cancel: false }
}

const iso = (d: Date | null) => (d ? d.toISOString() : null)
const BUYING_STAGES: ReadonlySet<string> = new Set(["QUOTATION", "QUOTE_APPROVAL", "PO_DRAFT", "PO_APPROVAL"])

export function mayDeptDecide(access: Access, actorId: string, req: Pick<Requisition, "requesterId" | "departmentId">): boolean {
  if (actorId === req.requesterId) return false
  if (access.permissions.has("requisition.dept_review_any")) return true
  return access.permissions.has("requisition.dept_review") && access.departmentId === req.departmentId
}

export function canFor(req: Pick<Requisition, "requesterId" | "departmentId" | "stage">, viewerId: string, access: Access): Can {
  const own = viewerId === req.requesterId
  const itDecider = access.permissions.has("requisition.it_decide")
  const ownerCancel = own && ownerMayCancel(req.stage)
  const managerCancel = itDecider && req.stage !== "DRAFT" && isOpen(req.stage)
  return {
    edit: own && req.stage === "DRAFT",
    submit: own && req.stage === "DRAFT",
    deptDecide: req.stage === "DEPT_REVIEW" && mayDeptDecide(access, viewerId, req),
    itDecide: req.stage === "IT_DECISION" && itDecider,
    cancel: ownerCancel || managerCancel,
    cancelNeedsNote: !ownerCancel && managerCancel,
    manageQuotes: req.stage === "QUOTATION" && access.permissions.has("quotation.manage"),
    approveQuote: req.stage === "QUOTE_APPROVAL" && access.permissions.has("quotation.approve"),
    managePo: req.stage === "PO_DRAFT" && access.permissions.has("po.manage"),
    approvePo: req.stage === "PO_APPROVAL" && access.permissions.has("po.approve"),
  }
}

export function toFullView(
  r: FullRequisition,
  viewerId: string,
  access: Access,
  names: Map<string, string>,
  reserved: { id: string; assetTag: string; name: string }[],
  purchaseOrder: { id: string; poNo: string; status: string } | null = null
): RequisitionView {
  const open = r.stages.find((s) => s.leftAt === null)
  return {
    id: r.id,
    refNo: r.refNo,
    stage: r.stage,
    publicStatus: publicStatus(r.stage),
    fulfilment: r.fulfilment,
    quantity: r.quantity,
    specification: r.specification,
    purpose: r.purpose,
    urgency: r.urgency,
    neededBy: r.neededBy ? dhakaDateKey(r.neededBy) : null,
    replacesAssetTag: r.replacesAssetTag,
    rejectionReason: r.rejectionReason,
    letterVersion: r.letterVersion,
    submittedAt: iso(r.submittedAt),
    closedAt: iso(r.closedAt),
    createdAt: r.createdAt.toISOString(),
    requester: { id: r.requester.id, fullName: r.requester.fullName, idCode: r.requester.idCode, designation: r.requester.designation },
    department: { id: r.department.id, name: r.department.name },
    category: { id: r.category.id, name: r.category.name, classification: r.category.classification },
    stages: r.stages.map((s) => ({
      stage: s.stage,
      holderRole: s.holderRole,
      holderLabel: s.holderUserId ? (names.get(s.holderUserId) ?? HOLDER_LABELS[s.holderRole]) : HOLDER_LABELS[s.holderRole],
      holderUserId: s.holderUserId,
      enteredAt: s.enteredAt.toISOString(),
      leftAt: iso(s.leftAt),
      exitAction: s.exitAction,
      actorName: s.actorId ? (names.get(s.actorId) ?? null) : null,
      // Buying notes often name vendors and prices (P2 review).
      note: BUYING_STAGES.has(s.stage) && !access.permissions.has("price.view") ? null : s.note,
    })),
    currentHolderSince: open ? open.enteredAt.toISOString() : null,
    reservedAssets: reserved,
    purchaseOrder,
    can: canFor(r, viewerId, access),
  }
}

export function toRequesterView(r: FullRequisition): RequesterView {
  return {
    id: r.id,
    refNo: r.refNo,
    category: { name: r.category.name },
    quantity: r.quantity,
    specification: r.specification,
    purpose: r.purpose,
    urgency: r.urgency,
    neededBy: r.neededBy ? dhakaDateKey(r.neededBy) : null,
    submittedAt: iso(r.submittedAt),
    publicStatus: publicStatus(r.stage),
    rejectionReason: r.rejectionReason,
    can: { cancel: false },
  }
}

/** Whole calendar days between two instants, counted on the Dhaka calendar (D-23, D-26). */
export function calendarDaysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((Date.parse(dhakaDateKey(to)) - Date.parse(dhakaDateKey(from))) / 86_400_000))
}

/** A department check that is this person's to do: their own department, or one routed to HR (D-05). */
export function isMyDeptCheck(access: Access, viewerId: string, req: Pick<Requisition, "requesterId" | "departmentId" | "deptReviewFallback">): boolean {
  if (viewerId === req.requesterId) return false
  if (access.permissions.has("requisition.dept_review") && access.departmentId === req.departmentId) return true
  return access.permissions.has("requisition.dept_review_any") && req.deptReviewFallback
}

/** Exactly what the letter prints, nothing more. `names` null = requester-level: no names or notes. */
export interface LetterSource {
  refNo: string | null
  submittedAt: string | null
  quantity: number
  specification: string
  purpose: string
  urgency: string
  neededBy: string | null
  replacesAssetTag: string | null
  requester: { fullName: string; idCode: string; designation: string | null }
  department: { name: string }
  category: { name: string }
  trail: { step: "DEPT_REVIEW" | "IT_DECISION"; decision: string | null; by: string | null; at: string | null }[]
}

export function toLetterSource(r: FullRequisition, names: Map<string, string> | null): LetterSource {
  const step = (stage: "DEPT_REVIEW" | "IT_DECISION") => {
    const s = r.stages.find((e) => e.stage === stage && e.leftAt)
    return {
      step: stage,
      decision: s?.exitAction ?? null,
      by: names && s?.actorId ? (names.get(s.actorId) ?? null) : null,
      at: s?.leftAt ? s.leftAt.toISOString() : null,
    }
  }
  return {
    refNo: r.refNo,
    submittedAt: iso(r.submittedAt),
    quantity: r.quantity,
    specification: r.specification,
    purpose: r.purpose,
    urgency: r.urgency,
    neededBy: r.neededBy ? dhakaDateKey(r.neededBy) : null,
    replacesAssetTag: r.replacesAssetTag,
    requester: { fullName: r.requester.fullName, idCode: r.requester.idCode, designation: r.requester.designation },
    department: { name: r.department.name },
    category: { name: r.category.name },
    trail: [step("DEPT_REVIEW"), step("IT_DECISION")],
  }
}
