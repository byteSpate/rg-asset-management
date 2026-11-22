import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../src/config/prisma"
import { resetDb } from "../src/test/db"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

async function makeUser(idCode: string, email: string) {
  const dept = await prisma.department.upsert({
    where: { code: "IT" },
    update: {},
    create: { code: "IT", name: "Information Technology" },
  })
  return prisma.user.create({
    data: { idCode, email, fullName: "Test", passwordHash: "x", role: "EMPLOYEE", departmentId: dept.id },
  })
}

describe("schema guarantees", () => {
  it("refuses to delete an AuditLog row", async () => {
    const row = await prisma.auditLog.create({ data: { entity: "USER", entityId: "x", action: "CREATE" } })
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/cannot be delete/)
  })

  it("refuses to update an AuditLog row", async () => {
    const row = await prisma.auditLog.create({ data: { entity: "USER", entityId: "x", action: "CREATE" } })
    await expect(
      prisma.auditLog.update({ where: { id: row.id }, data: { note: "rewritten" } })
    ).rejects.toThrow(/cannot be update/)
  })

  it("rejects a second user with the same idCode", async () => {
    await makeUser("RG-001", "a@rising.test")
    await expect(makeUser("RG-001", "b@rising.test")).rejects.toMatchObject({ code: "P2002" })
  })
})
