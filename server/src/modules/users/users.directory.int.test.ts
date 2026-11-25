import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeDepartment, makeUser } from "../../test/factories"
import { peopleDirectory } from "./users.directory"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("people directory (for handing items to someone)", () => {
  it("finds active people by name or ID Code, with their department; nothing private", async () => {
    const d = await makeDepartment("SALES", "Sales")
    const a = await makeUser({ departmentId: d.id, idCode: "RG-1042" })
    await makeUser({ departmentId: d.id, idCode: "RG-1043", isActive: false })
    const rows = await peopleDirectory("rg-104")
    expect(rows).toEqual([{ id: a.id, fullName: a.fullName, idCode: "RG-1042", department: "Sales" }])
  })
})
