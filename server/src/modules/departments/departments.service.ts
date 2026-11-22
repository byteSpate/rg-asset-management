import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { AppError } from "../../middleware/errorHandler"

async function assertFree(fields: { code?: string; name?: string }, exceptId?: string) {
  const not = exceptId ? { NOT: { id: exceptId } } : {}
  if (fields.code && (await prisma.department.findFirst({ where: { code: fields.code, ...not } }))) {
    throw new AppError(409, "Another department has this code", { field: "code" })
  }
  if (fields.name && (await prisma.department.findFirst({ where: { name: { equals: fields.name, mode: "insensitive" }, ...not } }))) {
    throw new AppError(409, "Another department has this name", { field: "name" })
  }
}

export function listDepartments({ all }: { all: boolean }) {
  return prisma.department.findMany({ where: all ? {} : { isActive: true }, orderBy: { name: "asc" } })
}

export async function createDepartment(input: { code: string; name: string }, actorId: string) {
  const data = { code: input.code.trim().toUpperCase(), name: input.name.trim() }
  await assertFree(data)
  return prisma.$transaction(async (tx) => {
    const d = await tx.department.create({ data })
    await writeAudit(tx, { entity: "DEPARTMENT", entityId: d.id, action: "CREATE", changedBy: actorId, after: data })
    return d
  })
}

export async function updateDepartment(id: string, patch: { code?: string; name?: string; isActive?: boolean }, actorId: string) {
  const data = {
    ...(patch.code !== undefined ? { code: patch.code.trim().toUpperCase() } : {}),
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
  }
  await assertFree(data, id)
  return prisma.$transaction(async (tx) => {
    const exists = await tx.department.findUnique({ where: { id } })
    if (!exists) throw new AppError(404, "Department not found")
    const d = await tx.department.update({ where: { id }, data })
    await writeAudit(tx, { entity: "DEPARTMENT", entityId: id, action: "UPDATE", changedBy: actorId, after: data })
    return d
  })
}
