import { z } from "zod"

import { dhakaDateKey } from "../../core/clock"

const text = z.string().trim().min(3, "Write at least 3 characters.").max(2000)
const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.")
  .refine((d) => {
    const t = new Date(`${d}T00:00:00+06:00`)
    return !Number.isNaN(t.getTime()) && dhakaDateKey(t) === d
  }, "Pick a real date.")
  .refine((d) => d >= dhakaDateKey(new Date()), "Pick today or a later date.")

// No .default() here: zod applies defaults inside .partial() too, so a PATCH
// would silently reset urgency (review, P1). Create adds the default.
const draftFields = z.object({
  categoryId: z.string().min(1, "Pick an item category."),
  quantity: z.int("Write a whole number.").min(1, "At least 1.").max(50, "At most 50 per requisition."),
  specification: text,
  purpose: text,
  urgency: z.enum(["NORMAL", "URGENT"]),
  neededBy: ymd.nullable().optional(),
  replacesAssetTag: z.string().trim().max(40).nullable().optional(),
})

export const draftSchema = draftFields.extend({ urgency: z.enum(["NORMAL", "URGENT"]).default("NORMAL") })
export const draftPatchSchema = draftFields.partial()

const note = z.string().trim().max(1000).optional()

export const deptDecisionSchema = z.object({ approve: z.boolean(), note })
export const itDecisionSchema = z.object({
  decision: z.enum(["FROM_STORE", "PURCHASE", "REJECT"]),
  assetIds: z.array(z.string().min(1)).max(50).optional(),
  note,
})
export const cancelSchema = z.object({ note })

export const listQuery = z.object({
  scope: z.enum(["mine", "dept_review", "it_decision", "buying", "all"]).default("mine"),
  stage: z
    .enum(["DRAFT", "DEPT_REVIEW", "IT_DECISION", "QUOTATION", "QUOTE_APPROVAL", "PO_DRAFT", "PO_APPROVAL", "AWAITING_DELIVERY", "QC", "AWAITING_HANDOVER", "CLOSED", "REJECTED", "CANCELLED"])
    .optional(),
  q: z.string().trim().max(80).optional(),
})

export const availableQuery = z.object({ categoryId: z.string().min(1) })
