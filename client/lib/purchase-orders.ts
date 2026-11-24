import type { PoStatus } from "./api/types"

export const PO_STATUS_LABELS: Record<PoStatus, string> = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Waiting for approval",
  APPROVED: "Approved, not sent",
  SENT: "Sent to vendor",
  PARTIALLY_RECEIVED: "Partly received",
  RECEIVED: "Received",
  CANCELLED: "Cancelled",
}
