import { z } from "zod"

const opt = (max: number) => z.string().trim().max(max).nullable().optional()

const vendorFields = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email("Write a valid email address.").trim().toLowerCase(),
  contactPerson: opt(120),
  phone: opt(40),
  address: opt(300),
  tradeLicenseNo: opt(60),
  binVat: opt(60),
  notes: opt(1000),
})

export const createVendorSchema = vendorFields
export const updateVendorSchema = vendorFields.partial().extend({ isActive: z.boolean().optional() })
export const listVendorsQuery = z.object({ all: z.enum(["1", "0"]).optional(), q: z.string().trim().max(80).optional() })

export type CreateVendorInput = z.input<typeof createVendorSchema>
export type UpdateVendorInput = z.input<typeof updateVendorSchema>
