import { describe, expect, it } from "vitest"

import { ROLE_DEFAULTS } from "../../core/permissions"
import { cardsFor } from "./dashboard.summary"

const perms = (role: keyof typeof ROLE_DEFAULTS) => new Set<string>(ROLE_DEFAULTS[role])

describe("home summary cards", () => {
  it("an employee sees only their own numbers", () => {
    expect(cardsFor(perms("EMPLOYEE"))).toEqual(["my_open", "my_done", "with_me"])
  })

  it("a reviewer sees their department first", () => {
    expect(cardsFor(perms("DEPT_REVIEWER"))[0]).toBe("dept_open")
  })

  it("the IT Manager sees company-wide work, never more than four cards", () => {
    expect(cardsFor(perms("IT_MANAGER"))).toEqual(["open_all", "po_open", "in_store", "in_use"])
  })

  it("the admin sees users first", () => {
    expect(cardsFor(perms("SYS_ADMIN"))[0]).toBe("users")
  })

  it("every role gets at least three cards", () => {
    for (const role of Object.keys(ROLE_DEFAULTS) as (keyof typeof ROLE_DEFAULTS)[]) expect(cardsFor(perms(role)).length, role).toBeGreaterThanOrEqual(3)
  })
})
