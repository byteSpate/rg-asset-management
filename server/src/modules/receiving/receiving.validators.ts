import { z } from "zod"

import { dhakaDateKey } from "../../core/clock"

const pastYmd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-24.")
  .refine((d) => {
    const t = new Date(`${d}T00:00:00+06:00`)
    return !Number.isNaN(t.getTime()) && dhakaDateKey(t) === d
  }, "Pick a real date.")
  .refine((d) => d <= dhakaDateKey(new Date()), "An invoice can't be dated in the future.")

const text = (max: number) => z.string().trim().max(max).nullable().optional()

export const receiveSchema = z.object({
  invoiceNo: text(60),
  invoiceDate: pastYmd.nullable().optional(),
  invoiceTotal: z.number().min(0).multipleOf(0.01, "Use at most 2 decimals.").max(1e10, "That amount is too large.").nullable().optional(),
  invoice: z.object({ publicId: z.string().min(1).max(300), fileName: z.string().trim().min(1).max(200), bytes: z.int().min(1).max(20_000_000), format: z.string().trim().min(1).max(10) }).nullable().optional(),
  ocr: z.object({ rawText: z.string().max(50_000), extracted: z.record(z.string(), z.unknown()), durationMs: z.int().min(0).max(600_000).nullable().optional() }).nullable().optional(),
  note: text(1000),
  units: z
    .array(z.object({ poLineId: z.string().min(1).optional(), serialNumber: text(80), brand: text(80), model: text(120) }))
    .min(1, "Add at least one unit.")
    .max(50, "At most 50 units per delivery."),
})
