import { z } from "zod"

/** Emails are trimmed and lower-cased before anything looks them up (Review Focus 5). */
export const emailField = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"))

export const loginSchema = z.object({ email: emailField, password: z.string().min(1) })
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(200) })
export const forgotPasswordSchema = z.object({ email: emailField })
export const resetPasswordSchema = z.object({ token: z.string().min(1), newPassword: z.string().min(8).max(200) })
