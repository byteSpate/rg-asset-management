import { describe, expect, it } from "vitest"

import type { PermissionKey } from "../../core/permissions"
import { viewLevel } from "./requisition.access"

const req = (stage: string, fulfilment: "PURCHASE" | "FROM_STORE" | null = "PURCHASE") => ({ requesterId: "emp", departmentId: "sales", stage: stage as never, fulfilment })
const viewer = (id: string, departmentId: string, perms: PermissionKey[]) => ({ id, departmentId, permissions: new Set(perms) })

describe("viewLevel", () => {
  it("the requester sees full detail until the IT decision, then the requester view", () => {
    const me = viewer("emp", "sales", ["requisition.create"])
    expect(viewLevel(req("DRAFT"), me)).toBe("full")
    expect(viewLevel(req("DEPT_REVIEW"), me)).toBe("full")
    expect(viewLevel(req("IT_DECISION"), me)).toBe("full")
    expect(viewLevel(req("QUOTATION"), me)).toBe("requester")
    expect(viewLevel(req("REJECTED"), me)).toBe("requester")
  })

  it("a department reviewer sees their own department's submitted requisitions only", () => {
    const same = viewer("rev", "sales", ["requisition.dept_review"])
    const other = viewer("rev2", "hr", ["requisition.dept_review"])
    expect(viewLevel(req("DEPT_REVIEW"), same)).toBe("full")
    expect(viewLevel(req("DRAFT"), same)).toBe("none")
    expect(viewLevel(req("DEPT_REVIEW"), other)).toBe("none")
  })

  it("an HR reviewer (any department) and the IT Manager see everything but drafts", () => {
    expect(viewLevel(req("DEPT_REVIEW"), viewer("hr", "hr", ["requisition.dept_review_any"]))).toBe("full")
    expect(viewLevel(req("QUOTATION"), viewer("itm", "it", ["requisition.it_decide"]))).toBe("full")
    expect(viewLevel(req("DRAFT"), viewer("itm", "it", ["requisition.it_decide"]))).toBe("none")
  })

  it("buying staff see requisitions from the quotation stage on, not before", () => {
    const proc = viewer("proc", "it", ["quotation.manage", "po.manage", "price.view"])
    expect(viewLevel(req("QUOTATION"), proc)).toBe("full")
    expect(viewLevel(req("PO_APPROVAL"), proc)).toBe("full")
    expect(viewLevel(req("IT_DECISION", null), proc)).toBe("none")
    expect(viewLevel(req("REJECTED", null), proc)).toBe("none")
  })

  it("view_all sees everything, even drafts; anyone else sees nothing", () => {
    expect(viewLevel(req("DRAFT"), viewer("mgmt", "x", ["requisition.view_all"]))).toBe("full")
    expect(viewLevel(req("DEPT_REVIEW"), viewer("qc", "x", ["qc.inspect"]))).toBe("none")
  })

  it("the IT Officer sees requisitions waiting for handover, and closed ones, from store or bought", () => {
    const ito = viewer("ito", "it", ["assignment.manage"])
    expect(viewLevel(req("AWAITING_HANDOVER", "FROM_STORE"), ito)).toBe("full")
    expect(viewLevel(req("AWAITING_HANDOVER", "PURCHASE"), ito)).toBe("full")
    expect(viewLevel(req("CLOSED", "FROM_STORE"), ito)).toBe("full")
    expect(viewLevel(req("QC", "PURCHASE"), ito)).toBe("none")
  })
})
