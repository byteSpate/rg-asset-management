import type { PermissionKey } from "../../core/permissions"
import type { RequisitionStage } from "../../generated/prisma/client"
import { ownerMayCancel } from "./requisition.machine"

export type ViewLevel = "full" | "requester" | "none"

export interface ReqForAccess {
  requesterId: string
  departmentId: string
  stage: RequisitionStage
  fulfilment?: "FROM_STORE" | "PURCHASE" | null
}

export interface Viewer {
  id: string
  departmentId: string
  permissions: ReadonlySet<PermissionKey>
}

/**
 * Who sees what (01-product-design §5). Enforced by the serializer: the
 * "requester" level leaves history and holders out of the response.
 */
export function viewLevel(req: ReqForAccess, viewer: Viewer): ViewLevel {
  const p = viewer.permissions
  const submitted = req.stage !== "DRAFT"
  if (p.has("requisition.view_all")) return "full"
  if (submitted && p.has("requisition.it_decide")) return "full"
  if (submitted && p.has("requisition.dept_review_any")) return "full"
  // Buying staff: only requisitions the IT Manager sent to buying (P2 review).
  if (req.fulfilment === "PURCHASE" && (p.has("quotation.manage") || p.has("quotation.approve") || p.has("po.manage") || p.has("po.approve"))) return "full"
  // Store from delivery on, QC from QC on (P3 roles; Store gets the P2 "delivery expected" link).
  const AFTER_PO = ["AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER", "CLOSED"]
  if (req.fulfilment === "PURCHASE" && AFTER_PO.includes(req.stage) && p.has("receiving.manage")) return "full"
  if (["QC", "AWAITING_HANDOVER", "CLOSED"].includes(req.stage) && p.has("qc.inspect")) return "full"
  // The IT Officer hands items over (P4): from the handover stage on.
  if (["AWAITING_HANDOVER", "CLOSED"].includes(req.stage) && p.has("assignment.manage")) return "full"
  if (submitted && p.has("requisition.dept_review") && viewer.departmentId === req.departmentId && viewer.id !== req.requesterId) return "full"
  if (viewer.id === req.requesterId) return ownerMayCancel(req.stage) ? "full" : "requester"
  return "none"
}
