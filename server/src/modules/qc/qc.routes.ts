import { Router, type Request } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { getUnit, inspect, qcQueue } from "./qc.service"
import { inspectSchema } from "./qc.validators"

const idParam = z.object({ id: z.string().min(1) })
const me = (req: Request) => req.user!.sub

/** Mounted at /api/qc. */
const router = Router()

router.get("/", requireAuth, requirePermission("qc.inspect"), async (req, res, next) => {
  try {
    res.json({ units: await qcQueue(me(req)) })
  } catch (err) {
    next(err)
  }
})

router.get("/units/:id", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ unit: await getUnit(String(req.params.id), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.post("/units/:id", requireAuth, requirePermission("qc.inspect"), validate({ params: idParam, body: inspectSchema }), async (req, res, next) => {
  try {
    res.status(201).json(await inspect(String(req.params.id), me(req), req.body))
  } catch (err) {
    next(err)
  }
})

export default router
