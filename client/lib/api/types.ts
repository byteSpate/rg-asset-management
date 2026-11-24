import type { PermissionKey } from "@/lib/permissions"

/** Hand-mirrored from the Prisma Role enum (server/prisma/schema.prisma). */
export type Role =
  | "EMPLOYEE" | "DEPT_REVIEWER" | "IT_MANAGER" | "IT_OFFICER" | "PROCUREMENT"
  | "STORE" | "QC" | "FINANCE" | "MANAGEMENT" | "SYS_ADMIN"

export const ROLES: Role[] = ["EMPLOYEE", "DEPT_REVIEWER", "IT_MANAGER", "IT_OFFICER", "PROCUREMENT", "STORE", "QC", "FINANCE", "MANAGEMENT", "SYS_ADMIN"]

export const ROLE_LABELS: Record<Role, string> = {
  EMPLOYEE: "Employee",
  DEPT_REVIEWER: "HR / Department user",
  IT_MANAGER: "IT Manager",
  IT_OFFICER: "IT Officer",
  PROCUREMENT: "Procurement Officer",
  STORE: "Store / Inventory Officer",
  QC: "QC/QA Officer",
  FINANCE: "Finance / Authorized user",
  MANAGEMENT: "Management",
  SYS_ADMIN: "System Administrator",
}

export interface PublicUser {
  id: string
  idCode: string
  fullName: string
  email: string
  role: Role
  departmentId: string
  departmentName: string
  isActive: boolean
  mustChangePassword: boolean
}

export interface LoginResponse {
  accessToken: string
  user: PublicUser
}

export interface MeResponse {
  user: PublicUser
  permissions: PermissionKey[]
}

export interface Department {
  id: string
  code: string
  name: string
  isActive: boolean
}

export interface UserAccount {
  id: string
  idCode: string
  fullName: string
  email: string
  phone: string | null
  designation: string | null
  role: Role
  departmentId: string
  department: { name: string; code: string }
  isActive: boolean
  deactivatedAt: string | null
  mustChangePassword: boolean
  inviteSentAt: string | null
  lastLoginAt: string | null
  createdAt: string
}

export interface UserDetail extends UserAccount {
  overrides: { key: PermissionKey; granted: boolean }[]
  effective: PermissionKey[]
}

export interface AppNotification {
  id: string
  kind: string
  title: string
  body: string | null
  link: string | null
  readAt: string | null
  createdAt: string
}

export interface WaitingItem {
  kind: string
  refNo: string
  title: string
  stageLabel: string
  since: string
  href: string
}

export interface SessionView {
  sessionId: string
  device: string
  ipAddress: string | null
  startedAt: string
  lastUsedAt: string
  current: boolean
}

export interface Category {
  id: string
  code: string
  name: string
  classification: "IT" | "NON_IT"
  requiresSerial: boolean
  defaultUsefulLifeMonths: number | null
  defaultWarrantyMonths: number | null
  qcChecklist: string[]
  isActive: boolean
}

export interface RequisitionCan {
  edit: boolean
  submit: boolean
  deptDecide: boolean
  itDecide: boolean
  cancel: boolean
  cancelNeedsNote: boolean
}

export interface StageEntry {
  stage: import("@/lib/requisitions").RequisitionStage
  holderRole: Role
  holderLabel: string
  holderUserId: string | null
  enteredAt: string
  leftAt: string | null
  exitAction: string | null
  actorName: string | null
  note: string | null
}

/** The full view (reviewers, IT Manager, Management, and the requester before the IT decision). */
export interface Requisition {
  id: string
  refNo: string | null
  stage: import("@/lib/requisitions").RequisitionStage
  publicStatus: import("@/lib/requisitions").PublicStatus
  fulfilment: "FROM_STORE" | "PURCHASE" | null
  quantity: number
  specification: string
  purpose: string
  urgency: "NORMAL" | "URGENT"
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
  stages: StageEntry[]
  currentHolderSince: string | null
  reservedAssets: { id: string; assetTag: string; name: string }[]
  can: RequisitionCan
}

/** What the requester gets after the IT decision: no history, no holders (SRS §4). */
export interface RequesterRequisition {
  id: string
  refNo: string | null
  category: { name: string }
  quantity: number
  specification: string
  purpose: string
  urgency: "NORMAL" | "URGENT"
  neededBy: string | null
  submittedAt: string | null
  publicStatus: import("@/lib/requisitions").PublicStatus
  rejectionReason: string | null
  can: { cancel: false }
}

export function isFullRequisition(r: Requisition | RequesterRequisition): r is Requisition {
  return "stages" in r
}

export interface RequisitionRow {
  id: string
  refNo: string | null
  item: string
  department: string
  requester: string
  stage: import("@/lib/requisitions").RequisitionStage | null
  publicStatus: import("@/lib/requisitions").PublicStatus
  urgency: "NORMAL" | "URGENT"
  holderSince: string | null
  daysWithHolder: number | null
  waitingForMe: boolean
}

export interface TrackingRow {
  id: string
  refNo: string | null
  item: string
  department: string
  stage: import("@/lib/requisitions").RequisitionStage
  holder: string
  daysWithHolder: number
  totalDays: number
  stuck: boolean
}

export interface DraftBody {
  categoryId: string
  quantity: number
  specification: string
  purpose: string
  urgency: "NORMAL" | "URGENT"
  neededBy?: string | null
  replacesAssetTag?: string | null
}
