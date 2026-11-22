import { describe, expect, it } from "vitest"

import { Role } from "../generated/prisma/enums"
import { effectivePermissions, NEVER_FOR_EMPLOYEE, PERMISSION_KEYS, ROLE_DEFAULTS, STAGE_CRITICAL_KEYS } from "./permissions"

describe("permission model", () => {
  it("has every key from 02-architecture §5, including dept_review_any", () => {
    expect(PERMISSION_KEYS).toContain("requisition.dept_review_any")
    expect(PERMISSION_KEYS).toHaveLength(26)
  })
  it("gives every role a default list built only from known keys", () => {
    for (const role of Object.values(Role)) {
      for (const key of ROLE_DEFAULTS[role]) expect(PERMISSION_KEYS).toContain(key)
    }
  })
  it("never lets an Employee see prices or vendors, even when granted", () => {
    const perms = effectivePermissions("EMPLOYEE", [
      { key: "price.view", granted: true },
      { key: "vendor.view", granted: true },
    ])
    for (const k of NEVER_FOR_EMPLOYEE) expect(perms.has(k)).toBe(false)
  })
  it("lets a Finance user see prices only when granted", () => {
    expect(effectivePermissions("FINANCE", []).has("price.view")).toBe(false)
    expect(effectivePermissions("FINANCE", [{ key: "price.view", granted: true }]).has("price.view")).toBe(true)
  })
  it("applies an explicit removal on top of the role default", () => {
    expect(effectivePermissions("IT_MANAGER", [{ key: "po.approve", granted: false }]).has("po.approve")).toBe(false)
  })
  it("gives everyone but the System Admin the right to write a requisition", () => {
    expect(effectivePermissions("SYS_ADMIN", []).has("requisition.create")).toBe(false)
    expect(effectivePermissions("QC", []).has("requisition.create")).toBe(true)
  })
  it("lists the stage-critical keys used by the deactivation guard", () => {
    expect([...STAGE_CRITICAL_KEYS]).toEqual([
      "requisition.it_decide", "quotation.approve", "po.approve", "receiving.manage", "qc.inspect", "assignment.manage",
    ])
  })
})
