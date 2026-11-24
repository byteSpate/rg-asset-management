import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import type { AssetCategory } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import type { CreateCategoryInput, UpdateCategoryInput } from "./categories.validators"

export interface CategoryView {
  id: string
  code: string
  name: string
  classification: "IT" | "NON_IT"
  requiresSerial: boolean
  defaultUsefulLifeMonths: number | null
  defaultWarrantyMonths: number | null
  qcChecklist: string[]
  isActive: boolean
}

function view(c: AssetCategory): CategoryView {
  return {
    id: c.id, code: c.code, name: c.name, classification: c.classification, requiresSerial: c.requiresSerial,
    defaultUsefulLifeMonths: c.defaultUsefulLifeMonths, defaultWarrantyMonths: c.defaultWarrantyMonths,
    qcChecklist: Array.isArray(c.qcChecklist) ? (c.qcChecklist as string[]) : [], isActive: c.isActive,
  }
}

async function assertFree(fields: { code?: string; name?: string }, exceptId?: string) {
  const not = exceptId ? { NOT: { id: exceptId } } : {}
  if (fields.code && (await prisma.assetCategory.findFirst({ where: { code: fields.code, ...not } }))) {
    throw new AppError(409, "Another category has this code", { field: "code" })
  }
  if (fields.name && (await prisma.assetCategory.findFirst({ where: { name: { equals: fields.name, mode: "insensitive" }, ...not } }))) {
    throw new AppError(409, "Another category has this name", { field: "name" })
  }
}

function clean<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>
}

export async function listCategories({ all }: { all: boolean }): Promise<CategoryView[]> {
  const rows = await prisma.assetCategory.findMany({ where: all ? {} : { isActive: true }, orderBy: { name: "asc" } })
  return rows.map(view)
}

export async function createCategory(input: CreateCategoryInput, actorId: string): Promise<CategoryView> {
  const data = {
    code: input.code.trim().toUpperCase(),
    name: input.name.trim(),
    classification: input.classification,
    requiresSerial: input.requiresSerial ?? true,
    defaultUsefulLifeMonths: input.defaultUsefulLifeMonths ?? null,
    defaultWarrantyMonths: input.defaultWarrantyMonths ?? null,
    qcChecklist: input.qcChecklist.map((s) => s.trim()),
  }
  await assertFree(data)
  return prisma.$transaction(async (tx) => {
    const c = await tx.assetCategory.create({ data })
    await writeAudit(tx, { entity: "CATEGORY", entityId: c.id, action: "CREATE", changedBy: actorId, after: data })
    return view(c)
  })
}

export async function updateCategory(id: string, patch: UpdateCategoryInput, actorId: string): Promise<CategoryView> {
  const data = clean({
    code: patch.code?.trim().toUpperCase(),
    name: patch.name?.trim(),
    classification: patch.classification,
    requiresSerial: patch.requiresSerial,
    defaultUsefulLifeMonths: patch.defaultUsefulLifeMonths,
    defaultWarrantyMonths: patch.defaultWarrantyMonths,
    qcChecklist: patch.qcChecklist?.map((s) => s.trim()),
    isActive: patch.isActive,
  })
  await assertFree({ code: data.code, name: data.name }, id)
  return prisma.$transaction(async (tx) => {
    if (!(await tx.assetCategory.findUnique({ where: { id } }))) throw new AppError(404, "Category not found")
    const c = await tx.assetCategory.update({ where: { id }, data })
    await writeAudit(tx, { entity: "CATEGORY", entityId: id, action: "UPDATE", changedBy: actorId, after: data })
    return view(c)
  })
}

const IT_CHECKS = ["Powers on", "No physical damage", "Matches PO spec", "Serial recorded"]
const NON_IT_CHECKS = ["No damage", "Matches PO spec", "All parts present"]

/** The pilot's starting categories (D-25). Existing rows are left as the admin edited them. */
export const DEFAULT_CATEGORIES = [
  { code: "LAPTOP", name: "Laptop", classification: "IT", requiresSerial: true, defaultUsefulLifeMonths: 48, defaultWarrantyMonths: 12, qcChecklist: IT_CHECKS },
  { code: "DESKTOP", name: "Desktop computer", classification: "IT", requiresSerial: true, defaultUsefulLifeMonths: 60, defaultWarrantyMonths: 12, qcChecklist: IT_CHECKS },
  { code: "MONITOR", name: "Monitor", classification: "IT", requiresSerial: true, defaultUsefulLifeMonths: 60, defaultWarrantyMonths: 12, qcChecklist: IT_CHECKS },
  { code: "PRINTER", name: "Printer", classification: "IT", requiresSerial: true, defaultUsefulLifeMonths: 60, defaultWarrantyMonths: 12, qcChecklist: IT_CHECKS },
  { code: "CHAIR", name: "Office chair", classification: "NON_IT", requiresSerial: false, defaultUsefulLifeMonths: 60, defaultWarrantyMonths: null, qcChecklist: NON_IT_CHECKS },
  { code: "DESK", name: "Desk", classification: "NON_IT", requiresSerial: false, defaultUsefulLifeMonths: 84, defaultWarrantyMonths: null, qcChecklist: NON_IT_CHECKS },
] as const

export async function ensureDefaultCategories(): Promise<void> {
  for (const c of DEFAULT_CATEGORIES) {
    await prisma.assetCategory.upsert({ where: { code: c.code }, update: {}, create: { ...c, qcChecklist: [...c.qcChecklist] } })
  }
}
