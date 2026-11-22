import { Router } from "express"

import { loginLimiter } from "../../middleware/rateLimit"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import * as c from "./auth.controller"
import { changePasswordSchema, forgotPasswordSchema, loginSchema, resetPasswordSchema } from "./auth.validators"

const router = Router()

router.post("/login", validate({ body: loginSchema }), loginLimiter, c.login)
router.post("/refresh", c.refresh)
router.post("/logout", c.logout)
router.post("/forgot-password", validate({ body: forgotPasswordSchema }), c.forgotPassword)
router.post("/reset-password", validate({ body: resetPasswordSchema }), c.resetPassword)
router.post("/change-password", requireAuth, validate({ body: changePasswordSchema }), c.changePassword)
router.get("/me", requireAuth, requirePermission(), c.me)
router.get("/sessions", requireAuth, c.sessions)
router.delete("/sessions/:sessionId", requireAuth, c.endSession)

export default router
