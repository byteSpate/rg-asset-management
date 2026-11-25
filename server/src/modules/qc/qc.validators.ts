import { z } from "zod"

export const inspectSchema = z.object({
  checklist: z.array(z.object({ item: z.string().min(1).max(200), ok: z.boolean(), note: z.string().trim().max(500).nullable().optional() })).max(50),
  result: z.enum(["PASS", "FAIL"]),
  note: z.string().trim().max(1000).nullable().optional(),
})
