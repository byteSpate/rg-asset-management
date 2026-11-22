import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { createDepartment, listDepartments, updateDepartment } from "./departments.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("departments", () => {
  it("creates with an upper-cased code and lists only active ones by default", async () => {
    const d = await createDepartment({ code: "sales", name: "Sales" }, "admin")
    expect(d.code).toBe("SALES")
    await updateDepartment(d.id, { isActive: false }, "admin")
    expect(await listDepartments({ all: false })).toHaveLength(0)
    expect(await listDepartments({ all: true })).toHaveLength(1)
  })
  it("rejects a duplicate name (409, field name)", async () => {
    await createDepartment({ code: "S1", name: "Sales" }, "admin")
    await expect(createDepartment({ code: "S2", name: "sales" }, "admin")).rejects.toMatchObject({ statusCode: 409, details: { field: "name" } })
  })
})
