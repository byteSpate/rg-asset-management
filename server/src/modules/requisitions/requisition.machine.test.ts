import { describe, expect, it } from "vitest"

import { isOpen, ownerMayCancel, publicStatus, transition } from "./requisition.machine"

describe("transition", () => {
  it.each([
    ["DRAFT", "submit", "DEPT_REVIEW", "DEPT_REVIEWER", "SUBMITTED"],
    ["DEPT_REVIEW", "dept_approve", "IT_DECISION", "IT_MANAGER", "APPROVED"],
    ["DEPT_REVIEW", "dept_reject", "REJECTED", null, "REJECTED"],
    ["IT_DECISION", "it_from_store", "AWAITING_HANDOVER", "IT_OFFICER", "APPROVED"],
    ["IT_DECISION", "it_purchase", "QUOTATION", "PROCUREMENT", "APPROVED"],
    ["IT_DECISION", "it_reject", "REJECTED", null, "REJECTED"],
    ["DRAFT", "cancel", "CANCELLED", null, "CANCELLED"],
    ["QUOTATION", "cancel", "CANCELLED", null, "CANCELLED"],
    ["AWAITING_HANDOVER", "cancel", "CANCELLED", null, "CANCELLED"],
    ["QUOTATION", "submit_selection", "QUOTE_APPROVAL", "IT_MANAGER", "SUBMITTED"],
    ["QUOTE_APPROVAL", "quote_approve", "PO_DRAFT", "PROCUREMENT", "APPROVED"],
    ["QUOTE_APPROVAL", "quote_send_back", "QUOTATION", "PROCUREMENT", "SENT_BACK"],
    ["PO_DRAFT", "po_submit", "PO_APPROVAL", "IT_MANAGER", "SUBMITTED"],
    ["PO_DRAFT", "po_reopen_quotes", "QUOTATION", "PROCUREMENT", "SENT_BACK"],
    ["PO_APPROVAL", "po_approve", "AWAITING_DELIVERY", "STORE", "APPROVED"],
    ["PO_APPROVAL", "po_send_back", "PO_DRAFT", "PROCUREMENT", "SENT_BACK"],
  ] as const)("%s + %s → %s", (from, action, to, holderRole, exit) => {
    expect(transition(from, action)).toEqual({ to, holderRole, exit })
  })

  it.each([
    ["QUOTATION", "dept_approve"],
    ["DRAFT", "it_purchase"],
    ["IT_DECISION", "submit"],
    ["CLOSED", "cancel"],
    ["REJECTED", "cancel"],
    ["CANCELLED", "cancel"],
  ] as const)("%s + %s is not allowed", (from, action) => {
    expect(transition(from, action)).toBeNull()
  })
})

describe("stage helpers", () => {
  it("open stages exclude the three end states", () => {
    expect(isOpen("PO_APPROVAL")).toBe(true)
    expect(["CLOSED", "REJECTED", "CANCELLED"].map((s) => isOpen(s as never))).toEqual([false, false, false])
  })
  it("the requester may cancel only before the IT decision", () => {
    expect(ownerMayCancel("DRAFT")).toBe(true)
    expect(ownerMayCancel("IT_DECISION")).toBe(true)
    expect(ownerMayCancel("QUOTATION")).toBe(false)
  })
  it("maps every stage after the IT decision to PROCESSING", () => {
    expect(publicStatus("DEPT_REVIEW")).toBe("WITH_DEPARTMENT")
    expect(publicStatus("IT_DECISION")).toBe("WITH_IT_MANAGER")
    for (const s of ["QUOTATION", "QUOTE_APPROVAL", "PO_DRAFT", "PO_APPROVAL", "AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER"] as const) {
      expect(publicStatus(s)).toBe("PROCESSING")
    }
    expect(publicStatus("CLOSED")).toBe("COMPLETED")
  })
})

describe("receiving stage recompute (02 §4)", () => {
  it.each([
    [2, 2, 0, "AWAITING_HANDOVER"],
    [2, 1, 1, "QC"],
    [2, 1, 0, "AWAITING_DELIVERY"],
    [2, 0, 0, "AWAITING_DELIVERY"],
  ] as const)("quantity %i, passed %i, awaiting QC %i → %s", async (quantity, passed, awaitingQc, want) => {
    const { nextReceivingStage } = await import("./requisition.machine")
    expect(nextReceivingStage({ quantity, passed, awaitingQc })).toBe(want)
  })

  it("moves only among the three receiving stages, with the right queue", async () => {
    const { recomputeTransition } = await import("./requisition.machine")
    expect(recomputeTransition("AWAITING_DELIVERY", "QC")).toEqual({ to: "QC", holderRole: "QC", exit: "ADVANCED" })
    expect(recomputeTransition("QC", "AWAITING_HANDOVER")).toEqual({ to: "AWAITING_HANDOVER", holderRole: "IT_OFFICER", exit: "ADVANCED" })
    expect(recomputeTransition("QC", "AWAITING_DELIVERY")).toEqual({ to: "AWAITING_DELIVERY", holderRole: "STORE", exit: "ADVANCED" })
    expect(recomputeTransition("PO_APPROVAL", "QC")).toBeNull()
    expect(recomputeTransition("QC", "CLOSED" as never)).toBeNull()
  })
})

describe("handover_complete", () => {
  it("closes a requisition from awaiting handover only", () => {
    expect(transition("AWAITING_HANDOVER", "handover_complete")).toEqual({ to: "CLOSED", holderRole: null, exit: "ADVANCED" })
    expect(transition("QC", "handover_complete")).toBeNull()
    expect(publicStatus("CLOSED")).toBe("COMPLETED")
  })
})
