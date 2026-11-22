import { Router } from "express"
import { z } from "zod"

import { isEditableSetting, SETTING_SCHEMAS } from "../../core/settings"
import { settingsHealth } from "../../core/settings.health"
import { getAllSettings, setSetting } from "../../core/settings.service"
import { AppError } from "../../middleware/errorHandler"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"

const router = Router()

router.get("/", requireAuth, requirePermission("settings.manage"), async (_req, res, next) => {
  try {
    res.json({ settings: await getAllSettings() })
  } catch (err) {
    next(err)
  }
})

router.get("/health", requireAuth, requirePermission("settings.manage"), async (_req, res, next) => {
  try {
    res.json(await settingsHealth())
  } catch (err) {
    next(err)
  }
})

router.put(
  "/:key",
  requireAuth,
  requirePermission("settings.manage"),
  validate({ params: z.object({ key: z.string() }), body: z.object({ value: z.unknown() }) }),
  async (req, res, next) => {
    try {
      const { key } = req.params as { key: string }
      if (!isEditableSetting(key)) throw new AppError(404, "Unknown setting")
      const value = SETTING_SCHEMAS[key].parse(req.body.value)
      await setSetting(key, value, req.user!.sub)
      res.status(204).end()
    } catch (err) {
      next(err)
    }
  }
)

export default router
