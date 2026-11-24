import { z } from "zod"

export const updatePoSchema = z.object({
  deliveryAddress: z.string().trim().min(5, "Write the full delivery address.").max(300).optional(),
  terms: z.string().trim().max(2000).nullable().optional(),
})
export const noteSchema = z.object({ note: z.string().trim().max(1000).optional() })
export const decisionSchema = z.object({ approve: z.boolean(), note: z.string().trim().max(1000).optional() })
export const listPoQuery = z.object({ status: z.enum(["DRAFT", "PENDING_APPROVAL", "APPROVED", "SENT", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]).optional() })
