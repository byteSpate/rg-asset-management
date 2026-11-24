/** Mirrors the server's RequisitionStage enum (server/prisma/schema.prisma). */
export const STAGES = [
  "DRAFT", "DEPT_REVIEW", "IT_DECISION", "QUOTATION", "QUOTE_APPROVAL", "PO_DRAFT", "PO_APPROVAL",
  "AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER", "CLOSED", "REJECTED", "CANCELLED",
] as const
export type RequisitionStage = (typeof STAGES)[number]

export const STAGE_LABELS: Record<RequisitionStage, string> = {
  DRAFT: "Draft",
  DEPT_REVIEW: "Department check",
  IT_DECISION: "IT decision",
  QUOTATION: "Quotations",
  QUOTE_APPROVAL: "Quotation approval",
  PO_DRAFT: "PO draft",
  PO_APPROVAL: "PO approval",
  AWAITING_DELIVERY: "Awaiting delivery",
  QC: "QC",
  AWAITING_HANDOVER: "Ready for handover",
  CLOSED: "Closed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
}

export type PublicStatus = "DRAFT" | "WITH_DEPARTMENT" | "WITH_IT_MANAGER" | "PROCESSING" | "REJECTED" | "CANCELLED" | "COMPLETED"

/** What the requester reads (SRS §4). */
export const PUBLIC_STATUS_LABELS: Record<PublicStatus, string> = {
  DRAFT: "Draft, not sent yet",
  WITH_DEPARTMENT: "With your department for checking",
  WITH_IT_MANAGER: "With the IT Manager for a decision",
  PROCESSING: "Approved — your requisition is being processed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed — the item was handed over",
}

export const EXIT_LABELS: Record<string, string> = {
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  SENT_BACK: "Sent back",
  CANCELLED: "Cancelled",
  ADVANCED: "Moved on",
}

export function itemLabel(name: string, quantity: number): string {
  return `${name} ×${quantity}`
}

/** IT decision options: "from store" only when enough matching units are free (D-07, D-09). */
export function decisionOptions({ available, quantity }: { available: number; quantity: number }) {
  return { fromStore: available >= quantity, purchase: true, reject: true }
}

/** The colour a requester's status card takes: green only for real progress. */
export function statusTone(s: PublicStatus): "success" | "danger" | "neutral" {
  if (s === "PROCESSING" || s === "COMPLETED") return "success"
  if (s === "REJECTED") return "danger"
  return "neutral"
}
