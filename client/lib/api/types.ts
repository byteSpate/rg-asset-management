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

/**
 * What the server hands out to upload a file: Cloudinary's fields, or (when the server keeps files
 * on its own disk, MEDIA_DRIVER=local) the address to post to.
 */
export type SignedUpload =
  | { cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string; publicId: string; type: string; allowedFormats: string; resourceType: "image" | "raw"; uploadUrl?: undefined }
  | { uploadUrl: string; timestamp: number; signature: string; folder: string; publicId: string; allowedFormats: string }

/** One live count on the home page (GET /api/dashboard/summary). */
export interface SummaryCard {
  key: string
  label: string
  value: number
  hint: string
  href: string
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
  manageQuotes: boolean
  approveQuote: boolean
  managePo: boolean
  approvePo: boolean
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
  purchaseOrder: { id: string; poNo: string; status: PoStatus } | null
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

export interface Vendor {
  id: string
  code: string
  name: string
  contactPerson: string | null
  email: string
  phone: string | null
  address: string | null
  tradeLicenseNo: string | null
  binVat: string | null
  notes: string | null
  isActive: boolean
}

/** Amounts and vendor are absent for people without price.view / vendor.view (D-20). */
export interface Quotation {
  id: string
  requisitionId: string
  quantity: number
  deliveryDays: number | null
  warrantyMonths: number | null
  validUntil: string | null
  notes: string | null
  hasFile: boolean
  isSelected: boolean
  selectionNote: string | null
  createdAt: string
  unitPrice?: string
  otherCharges?: string
  totalPrice?: string
  vendor?: { id: string; code: string; name: string }
}

export interface QuotationBody {
  vendorId: string
  unitPrice: number
  quantity: number
  otherCharges: number
  deliveryDays?: number | null
  warrantyMonths?: number | null
  validUntil?: string | null
  notes?: string | null
}

export type PoStatus = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "SENT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED"

export interface PurchaseOrder {
  id: string
  poNo: string
  status: PoStatus
  requisition: { id: string; refNo: string | null; stage: string }
  vendor: { id: string; code: string; name: string; email: string; address: string | null; contactPerson: string | null }
  lines: { description: string; quantity: number; unitPrice: string; lineTotal: string }[]
  subtotal: string
  otherCharges: string
  total: string
  deliveryAddress: string
  terms: string | null
  createdAt: string
  approvedAt: string | null
  approvedByName: string | null
  sentAt: string | null
  sentTo: string | null
  sendCount: number
  sendUnknown: boolean
  dispatches: { kind: "SEND" | "RESEND"; to: string; cc: string[]; status: string; sentAt: string; sentByName: string | null; note: string | null }[]
  can: { edit: boolean; submit: boolean; decide: boolean; retrySend: boolean; resend: boolean; reopenQuotes: boolean }
}

export interface PoRow {
  id: string
  poNo: string
  status: PoStatus
  vendorName: string
  total: string
  requisitionRef: string | null
  createdAt: string
}

// ── P3 receiving and QC ───────────────────────

export type UnitStatus = "AWAITING_QC" | "PASSED" | "FAILED_RETURNED"

export interface AwaitingDeliveryRow {
  poId: string
  poNo: string
  requisitionId: string
  requisitionRef: string | null
  itemName: string
  description: string
  quantity: number
  outstanding: number
  sentAt: string | null
  status: string
  vendorName?: string
}

export interface ReceiveForm extends AwaitingDeliveryRow {
  requiresSerial: boolean
  mediaConfigured: boolean
  lines: { id: string; description: string; quantity: number; outstanding: number; unitPrice?: string }[]
  receipts: { id: string; grnNo: string; receivedAt: string; units: number }[]
  total?: string
}

export interface ReceivedUnitView {
  id: string
  serialNumber: string | null
  brand: string | null
  model: string | null
  status: UnitStatus
  assetId: string | null
  assetTag: string | null
}

export interface Receipt {
  id: string
  grnNo: string
  poId: string
  poNo: string
  requisitionId: string
  requisitionRef: string | null
  itemName: string
  receivedAt: string
  receivedByName: string
  invoiceNo: string | null
  invoiceDate: string | null
  hasInvoiceFile: boolean
  note: string | null
  units: ReceivedUnitView[]
  invoiceTotal?: string | null
  vendorName?: string
}

export interface ReceiveBody {
  invoiceNo?: string | null
  invoiceDate?: string | null
  invoiceTotal?: number | null
  invoice?: { publicId: string; fileName: string; bytes: number; format: string } | null
  ocr?: { rawText: string; extracted: Record<string, unknown>; durationMs?: number | null } | null
  note?: string | null
  units: { serialNumber?: string | null; brand?: string | null; model?: string | null }[]
}

export type AssetStatus = "RETIRED" | "IN_USE" | "RESERVED" | "IN_STORE"

export interface Asset {
  id: string
  assetTag: string
  categoryId: string
  categoryName: string
  name: string
  brand: string | null
  model: string | null
  serialNumber: string | null
  source: "QC_PASSED" | "GO_LIVE_IMPORT"
  status: AssetStatus
  location: string | null
  purchaseDate: string | null
  warrantyMonths: number | null
  warrantyStart: string | null
  warrantyEnd: string | null
  usefulLifeMonths: number | null
  usefulLifeConfirmed: boolean
  reservedForId: string | null
  reservedForRef: string | null
  createdAt: string
  purchaseCost?: string | null
  vendorName?: string | null
  needsCheck: boolean
  needsRecheck: boolean
  retiredAt: string | null
  retirementReason: string | null
  holder: { id: string; fullName: string; idCode: string } | null
  assignment: { id: string; assignedAt: string; acknowledgedAt: string | null; conditionOut: string } | null
}

export type Condition = "NEW" | "GOOD" | "FAIR" | "DAMAGED"

export interface HistoryEvent {
  at: string
  kind: "IMPORTED" | "RECEIVED" | "QC_PASSED" | "QC_FAILED" | "HANDED_OVER" | "ACKNOWLEDGED" | "RETURNED" | "RETURNED_ON_LEAVING" | "HANDOVER_CORRECTED" | "CORRECTED" | "USEFUL_LIFE" | "RETIRED"
  title: string
  detail: string | null
  actorName: string | null
}

export type CorrectableField = "serialNumber" | "brand" | "model" | "location" | "warrantyMonths"

export interface QcQueueRow {
  unitId: string
  grnNo: string
  receivedAt: string
  itemName: string
  requisitionRef: string | null
  serialNumber: string | null
  brand: string | null
  model: string | null
}

export interface QcChecklistAnswer {
  item: string
  ok: boolean
  note?: string | null
}

export interface QcUnit {
  id: string
  status: UnitStatus
  serialNumber: string | null
  brand: string | null
  model: string | null
  grnNo: string
  receiptId: string
  receivedAt: string
  itemName: string
  requisitionRef: string | null
  description: string
  checklist: string[]
  inspections: { id: string; result: "PASS" | "FAIL"; note: string | null; inspectedAt: string; inspectorName: string; checklist: QcChecklistAnswer[] }[]
  asset: Asset | null
}

// ── P5 reports ────────────────────────────────

export interface ReportTable {
  key: string
  title: string
  subtitle: string
  columns: { key: string; label: string; kind: "text" | "int" | "money" | "date" }[]
  rows: Record<string, string | number | null>[]
  totals?: Record<string, string | number | null>
}

export interface DashboardCharts {
  daysPerStage: { stage: string; days: number; count: number }[]
  qcByVendor: { vendor: string; passed: number; failed: number }[]
  warrantiesByMonth: { month: string; count: number }[]
  purchasesByVendor?: { vendor: string; total: number }[]
}
