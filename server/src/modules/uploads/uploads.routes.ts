import { Router } from "express"
import { z } from "zod"

import { ATTACHMENT_KINDS, signUpload } from "../../core/media"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"

const router = Router()

/** Owner checks are added by each phase's "record the attachment" step (D-21); signing alone stores nothing. */
router.post(
  "/sign",
  requireAuth,
  requirePermission(),
  validate({ body: z.object({ kind: z.enum(ATTACHMENT_KINDS), ownerId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/) }) }),
  (req, res, next) => {
    try {
      res.json(signUpload(req.body.kind, req.body.ownerId, req.user!.sub))
    } catch (err) {
      next(err)
    }
  }
)

export default router
