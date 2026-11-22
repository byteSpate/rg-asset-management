import prisma from "../config/prisma"
import type { Role } from "../generated/prisma/enums"

let n = 0

export async function makeDepartment(code = "IT", name = "Information Technology") {
  return prisma.department.upsert({ where: { code }, update: {}, create: { code, name } })
}

export async function makeUser(over: { role?: Role; departmentId?: string; email?: string; idCode?: string; isActive?: boolean } = {}) {
  n += 1
  const dept = over.departmentId ? { id: over.departmentId } : await makeDepartment()
  return prisma.user.create({
    data: {
      idCode: over.idCode ?? `T-${n}`,
      email: over.email ?? `user${n}@rising.test`,
      fullName: `User ${n}`,
      passwordHash: "x",
      role: over.role ?? "EMPLOYEE",
      departmentId: dept.id,
      isActive: over.isActive ?? true,
    },
  })
}
