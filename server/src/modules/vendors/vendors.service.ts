import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { nextNumber } from "../../core/ids"
import type { Vendor } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import type { CreateVendorInput, UpdateVendorInput } from "./vendors.validators"

export interface VendorView {
  id: string
  code: string
  name: string
  contactPerson: string | null
  email: string
  phone: string | null
  address: string | null
  tradeLicenseNo: string | null
  binVat: string | null
  notes: string | null
  isActive: boolean
}

function view(v: Vendor): VendorView {
  return {
    id: v.id, code: v.code, name: v.name, contactPerson: v.contactPerson, email: v.email, phone: v.phone, address: v.address,
    tradeLicenseNo: v.tradeLicenseNo, binVat: v.binVat, notes: v.notes, isActive: v.isActive,
  }
}

const trimOrNull = (s: string | null | undefined) => (s === undefined ? undefined : s?.trim() || null)

async function assertFreeName(name: string | undefined, exceptId?: string) {
  if (!name) return
  const clash = await prisma.vendor.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) } })
  if (clash) throw new AppError(409, "Another vendor has this name", { field: "name" })
}

export async function listVendors({ all, q }: { all: boolean; q?: string }): Promise<VendorView[]> {
  const term = q?.trim()
  const rows = await prisma.vendor.findMany({
    where: {
      ...(all ? {} : { isActive: true }),
      ...(term ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { code: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } }] } : {}),
    },
    orderBy: { name: "asc" },
  })
  return rows.map(view)
}

export async function createVendor(input: CreateVendorInput, actorId: string): Promise<VendorView> {
  const name = input.name.trim()
  await assertFreeName(name)
  return prisma.$transaction(async (tx) => {
    const code = await nextNumber(tx, "VEN")
    const v = await tx.vendor.create({
      data: {
        code, name, email: input.email.trim().toLowerCase(), contactPerson: trimOrNull(input.contactPerson), phone: trimOrNull(input.phone),
        address: trimOrNull(input.address), tradeLicenseNo: trimOrNull(input.tradeLicenseNo), binVat: trimOrNull(input.binVat), notes: trimOrNull(input.notes),
        createdBy: actorId,
      },
    })
    await writeAudit(tx, { entity: "VENDOR", entityId: v.id, action: "CREATE", changedBy: actorId, after: { code, name } })
    return view(v)
  })
}

export async function updateVendor(id: string, patch: UpdateVendorInput, actorId: string): Promise<VendorView> {
  await assertFreeName(patch.name?.trim(), id)
  const data = Object.fromEntries(
    Object.entries({
      name: patch.name?.trim(),
      email: patch.email?.trim().toLowerCase(),
      contactPerson: trimOrNull(patch.contactPerson),
      phone: trimOrNull(patch.phone),
      address: trimOrNull(patch.address),
      tradeLicenseNo: trimOrNull(patch.tradeLicenseNo),
      binVat: trimOrNull(patch.binVat),
      notes: trimOrNull(patch.notes),
      isActive: patch.isActive,
    }).filter(([, v]) => v !== undefined)
  )
  return prisma.$transaction(async (tx) => {
    if (!(await tx.vendor.findUnique({ where: { id } }))) throw new AppError(404, "Vendor not found")
    const v = await tx.vendor.update({ where: { id }, data: { ...data, updatedBy: actorId } })
    await writeAudit(tx, { entity: "VENDOR", entityId: id, action: patch.isActive === false ? "DEACTIVATE" : patch.isActive === true ? "REACTIVATE" : "UPDATE", changedBy: actorId, after: data })
    return view(v)
  })
}
