import { Router, type Request } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { acknowledge, assign, correctHandover, handover, returnAsset } from "./assignment.service"
import { registerAssignmentQueues } from "./assignment.waiting"
import { registerLeaverHook } from "./leaver"

registerLeaverHook()
registerAssignmentQueues()

const idParam = z.object({ id: z.string().min(1) })
const condition = z.enum(["NEW", "GOOD", "FAIR", "DAMAGED"])
const note = z.string().trim().max(1000).nullable().optional()
const me = (req: Request) => req.user!.sub
const id = (req: Request) => String(req.params.id)

/** Mounted at /api: custody actions. */
const router = Router()

router.post("/requisitions/:id/handover", requireAuth, requirePermission("assignment.manage"), validate({ params: idParam, body: z.object({ assetId: z.string().min(1), conditionOut: condition, note }) }), async (req, res, next) => {
  try {
    res.status(201).json({ assignment: await handover(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/assignments/:id/acknowledge", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ assignment: await acknowledge(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.post("/assets/:id/return", requireAuth, requirePermission("assignment.manage"), validate({ params: idParam, body: z.object({ conditionIn: condition, note }) }), async (req, res, next) => {
  try {
    res.json({ assignment: await returnAsset(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/assets/:id/assign", requireAuth, requirePermission("assignment.manage"), validate({ params: idParam, body: z.object({ userId: z.string().min(1), conditionOut: condition, note }) }), async (req, res, next) => {
  try {
    res.status(201).json({ assignment: await assign(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/assets/:id/correct-handover", requireAuth, requirePermission("assignment.manage"), validate({ params: idParam, body: z.object({ userId: z.string().min(1), reason: z.string().trim().max(1000) }) }), async (req, res, next) => {
  try {
    res.status(201).json({ assignment: await correctHandover(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

export default router
