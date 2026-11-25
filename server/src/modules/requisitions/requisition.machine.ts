import type { RequisitionStage, Role, StageExit } from "../../generated/prisma/client"

/** The P1 actions. P2+ add quotation, PO, receiving and handover actions. */
export type ReqAction =
  | "submit" | "dept_approve" | "dept_reject" | "it_from_store" | "it_purchase" | "it_reject" | "cancel"
  // P2 buying
  | "submit_selection" | "quote_approve" | "quote_send_back" | "po_submit" | "po_reopen_quotes" | "po_approve" | "po_send_back"
  // P4 item life
  | "handover_complete"

export interface Transition {
  to: RequisitionStage
  /** The queue that holds it next; null when the target is an end state. */
  holderRole: Role | null
  exit: StageExit
}

const TABLE: Partial<Record<RequisitionStage, Partial<Record<ReqAction, Transition>>>> = {
  DRAFT: { submit: { to: "DEPT_REVIEW", holderRole: "DEPT_REVIEWER", exit: "SUBMITTED" } },
  DEPT_REVIEW: {
    dept_approve: { to: "IT_DECISION", holderRole: "IT_MANAGER", exit: "APPROVED" },
    dept_reject: { to: "REJECTED", holderRole: null, exit: "REJECTED" },
  },
  IT_DECISION: {
    it_from_store: { to: "AWAITING_HANDOVER", holderRole: "IT_OFFICER", exit: "APPROVED" },
    it_purchase: { to: "QUOTATION", holderRole: "PROCUREMENT", exit: "APPROVED" },
    it_reject: { to: "REJECTED", holderRole: null, exit: "REJECTED" },
  },
  QUOTATION: { submit_selection: { to: "QUOTE_APPROVAL", holderRole: "IT_MANAGER", exit: "SUBMITTED" } },
  QUOTE_APPROVAL: {
    quote_approve: { to: "PO_DRAFT", holderRole: "PROCUREMENT", exit: "APPROVED" },
    quote_send_back: { to: "QUOTATION", holderRole: "PROCUREMENT", exit: "SENT_BACK" },
  },
  PO_DRAFT: {
    po_submit: { to: "PO_APPROVAL", holderRole: "IT_MANAGER", exit: "SUBMITTED" },
    po_reopen_quotes: { to: "QUOTATION", holderRole: "PROCUREMENT", exit: "SENT_BACK" },
  },
  PO_APPROVAL: {
    po_approve: { to: "AWAITING_DELIVERY", holderRole: "STORE", exit: "APPROVED" },
    po_send_back: { to: "PO_DRAFT", holderRole: "PROCUREMENT", exit: "SENT_BACK" },
  },
  AWAITING_HANDOVER: { handover_complete: { to: "CLOSED", holderRole: null, exit: "ADVANCED" } },
}

const END_STAGES: ReadonlySet<RequisitionStage> = new Set(["CLOSED", "REJECTED", "CANCELLED"])

export function isOpen(stage: RequisitionStage): boolean {
  return !END_STAGES.has(stage)
}

/** The allowed move from `stage` on `action`, or null. Cancel works from any open stage. */
export function transition(stage: RequisitionStage, action: ReqAction): Transition | null {
  if (action === "cancel") return isOpen(stage) ? { to: "CANCELLED", holderRole: null, exit: "CANCELLED" } : null
  return TABLE[stage]?.[action] ?? null
}

/** The requester may withdraw their own requisition before the IT Manager decides. */
export function ownerMayCancel(stage: RequisitionStage): boolean {
  return stage === "DRAFT" || stage === "DEPT_REVIEW" || stage === "IT_DECISION"
}

export type PublicStatus = "DRAFT" | "WITH_DEPARTMENT" | "WITH_IT_MANAGER" | "PROCESSING" | "REJECTED" | "CANCELLED" | "COMPLETED"

/** What the requester is told (SRS §4): after the IT decision, only "being processed". */
export function publicStatus(stage: RequisitionStage): PublicStatus {
  switch (stage) {
    case "DRAFT": return "DRAFT"
    case "DEPT_REVIEW": return "WITH_DEPARTMENT"
    case "IT_DECISION": return "WITH_IT_MANAGER"
    case "REJECTED": return "REJECTED"
    case "CANCELLED": return "CANCELLED"
    case "CLOSED": return "COMPLETED"
    default: return "PROCESSING"
  }
}

export type ReceivingStage = "AWAITING_DELIVERY" | "QC" | "AWAITING_HANDOVER"

const RECEIVING_HOLDER: Record<ReceivingStage, Role> = { AWAITING_DELIVERY: "STORE", QC: "QC", AWAITING_HANDOVER: "IT_OFFICER" }

/** Where a bought requisition sits after a receive or an inspection (02 §4, in this order). */
export function nextReceivingStage(c: { quantity: number; passed: number; awaitingQc: number }): ReceivingStage {
  if (c.passed >= c.quantity) return "AWAITING_HANDOVER"
  if (c.awaitingQc > 0) return "QC"
  return "AWAITING_DELIVERY"
}

/** The `recompute` move: only among the three receiving stages; only receiving and QC call it. */
export function recomputeTransition(from: RequisitionStage, to: RequisitionStage): Transition | null {
  if (!(from in RECEIVING_HOLDER) || !(to in RECEIVING_HOLDER) || from === to) return null
  return { to, holderRole: RECEIVING_HOLDER[to as ReceivingStage], exit: "ADVANCED" }
}
