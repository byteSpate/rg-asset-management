import { z } from "zod"

import { dhakaDateKey } from "../../core/clock"

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.")
  .refine((d) => {
    const t = new Date(`${d}T00:00:00+06:00`)
    return !Number.isNaN(t.getTime()) && dhakaDateKey(t) === d
  }, "Pick a real date.")
  .refine((d) => d >= dhakaDateKey(new Date()), "Pick today or a later date.")

const fields = z.object({
  vendorId: z.string().min(1, "Pick a vendor."),
  unitPrice: z.number().positive("Write a price above zero.").max(1e11),
  quantity: z.int().min(1).max(50),
  otherCharges: z.number().min(0).max(1e11),
  deliveryDays: z.int().min(0).max(365).nullable().optional(),
  warrantyMonths: z.int().min(0).max(120).nullable().optional(),
  validUntil: ymd.nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
})

export const createQuotationSchema = fields.extend({ otherCharges: z.number().min(0).max(1e11).default(0) })
export const updateQuotationSchema = fields.partial()
export const selectSchema = z.object({ note: z.string().trim().max(500) })
export const decisionSchema = z.object({ approve: z.boolean(), note: z.string().trim().max(1000).optional() })
export const attachmentSchema = z.object({
  publicId: z.string().min(1).max(300),
  fileName: z.string().trim().min(1).max(200),
  bytes: z.int().min(1).max(20_000_000),
  format: z.enum(["jpg", "jpeg", "png", "webp", "heic", "pdf"]),
})
