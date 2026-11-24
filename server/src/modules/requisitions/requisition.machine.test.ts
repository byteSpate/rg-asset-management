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
