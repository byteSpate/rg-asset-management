import { z } from "zod"

export const departmentCode = z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9-]{2,12}$/, "Use 2–12 letters, digits or dashes"))
export const createDepartmentSchema = z.object({ code: departmentCode, name: z.string().trim().min(1).max(80) })
export const updateDepartmentSchema = z.object({ code: departmentCode.optional(), name: z.string().trim().min(1).max(80).optional(), isActive: z.boolean().optional() })
export const listDepartmentsQuery = z.object({ all: z.enum(["1", "0"]).optional() })
