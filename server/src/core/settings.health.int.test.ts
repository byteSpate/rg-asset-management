import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../config/prisma"
import { resetDb } from "../test/db"
import { makeDepartment, makeUser } from "../test/factories"
import { setOverride } from "./permissions.service"
import { STAGE_CRITICAL_KEYS } from "./permissions"
import { settingsHealth } from "./settings.health"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("settingsHealth", () => {
  it("lists every stage-critical key with no active holder", async () => {
    await makeUser({ role: "SYS_ADMIN" })
    const h = await settingsHealth()
    expect(h.missingHolders).toEqual([...STAGE_CRITICAL_KEYS])
  })
  it("drops a key once someone holds it", async () => {
    await makeUser({ role: "IT_MANAGER" })
    const h = await settingsHealth()
    expect(h.missingHolders).not.toContain("requisition.it_decide")
    expect(h.missingHolders).not.toContain("po.approve")
  })
  it("lists departments with no reviewer when nobody holds dept_review_any", async () => {
    const sales = await makeDepartment("SALES", "Sales")
    await makeUser({ departmentId: sales.id })
    const h = await settingsHealth()
    expect(h.departmentsWithoutReviewer).toContainEqual({ id: sales.id, name: "Sales" })
  })
  it("lists none when an HR fallback reviewer exists", async () => {
    const admin = await makeUser({ role: "SYS_ADMIN" })
    await makeDepartment("SALES", "Sales")
    const hr = await makeUser({ role: "DEPT_REVIEWER" })
    await setOverride(hr.id, "requisition.dept_review_any", true, admin.id)
    expect((await settingsHealth()).departmentsWithoutReviewer).toEqual([])
  })
})
