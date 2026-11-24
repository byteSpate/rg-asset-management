import { z } from "zod"

const code = z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9-]{2,16}$/, "Use 2–16 letters, digits or dashes"))
const checklist = z.array(z.string().trim().min(1, "A checklist line cannot be empty").max(120)).min(1, "Add at least one check").max(10, "Keep it to 10 checks or fewer")
const months = z.int().min(1).max(240).nullable().optional()

// No defaults here: zod applies .default() even inside .partial(), so a PATCH
// with one field would silently reset the others (review, P1).
const categoryFields = z.object({
  code,
  name: z.string().trim().min(1).max(80),
  classification: z.enum(["IT", "NON_IT"]),
  requiresSerial: z.boolean(),
  defaultUsefulLifeMonths: months,
  defaultWarrantyMonths: months,
  qcChecklist: checklist,
})

export const createCategorySchema = categoryFields.extend({ requiresSerial: z.boolean().default(true) })
export const updateCategorySchema = categoryFields.partial().extend({ isActive: z.boolean().optional() })
export const listCategoriesQuery = z.object({ all: z.enum(["1", "0"]).optional() })

export type CreateCategoryInput = z.input<typeof createCategorySchema>
export type UpdateCategoryInput = z.input<typeof updateCategorySchema>
