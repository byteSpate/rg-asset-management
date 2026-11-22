import { z } from "zod"

import { Role } from "../../generated/prisma/enums"
import { emailField } from "../auth/auth.validators"

const idCode = z.string().trim().toUpperCase().pipe(z.string().regex(/^[A-Z0-9-]{1,24}$/, "Use letters, digits or dashes (max 24)"))
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional()

export const createUserSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: emailField,
  idCode: z.union([idCode, z.literal(""), z.null()]).optional(),
  role: z.enum(Role),
  departmentId: z.string().min(1),
  phone: optionalText(30),
  designation: optionalText(80),
})

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  email: emailField.optional(),
  idCode: idCode.optional(),
  role: z.enum(Role).optional(),
  departmentId: z.string().min(1).optional(),
  phone: optionalText(30),
  designation: optionalText(80),
})

export const listUsersQuery = z.object({
  q: z.string().trim().max(80).optional(),
  departmentId: z.string().optional(),
  role: z.enum(Role).optional(),
  active: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
})

export const permissionBody = z.object({ granted: z.boolean().nullable() })
