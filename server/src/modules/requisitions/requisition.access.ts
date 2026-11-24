import type { PermissionKey } from "../../core/permissions"
import type { RequisitionStage } from "../../generated/prisma/client"
import { ownerMayCancel } from "./requisition.machine"

export type ViewLevel = "full" | "requester" | "none"

export interface ReqForAccess {
  requesterId: string
  departmentId: string
  stage: RequisitionStage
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
  // Buying staff from the quotation stage on (P2).
  const buying = !["DRAFT", "DEPT_REVIEW", "IT_DECISION"].includes(req.stage)
  if (buying && (p.has("quotation.manage") || p.has("quotation.approve") || p.has("po.manage") || p.has("po.approve"))) return "full"
  if (submitted && p.has("requisition.dept_review") && viewer.departmentId === req.departmentId && viewer.id !== req.requesterId) return "full"
  if (viewer.id === req.requesterId) return ownerMayCancel(req.stage) ? "full" : "requester"
  return "none"
}
