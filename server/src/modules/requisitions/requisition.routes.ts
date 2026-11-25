import { registerReceivingQueues } from "../receiving/receiving.waiting"
import { Router, type Request } from "express"
import { z } from "zod"

import { renderLetterhead, renderPdf } from "../../core/pdf"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { renderRequisitionLetter } from "./requisition.letter"
import {
  availableAssets,
  cancel,
  createDraft,
  deptDecide,
  getRequisition,
  itDecide,
  letterSource,
  listRequisitions,
  submit,
  trackingBoard,
  updateDraft,
} from "./requisition.service"
import { availableQuery, cancelSchema, deptDecisionSchema, draftPatchSchema, draftSchema, itDecisionSchema, listQuery } from "./requisition.validators"
import { registerRequisitionQueues } from "./requisition.waiting"

registerRequisitionQueues()
registerReceivingQueues()

const router = Router()
const idParam = z.object({ id: z.string().min(1) })
const me = (req: Request) => req.user!.sub
const id = (req: Request) => String(req.params.id)

// Fixed paths first, so they are not read as an :id.
router.get("/tracking", requireAuth, requirePermission("requisition.view_all"), async (_req, res, next) => {
  try {
    res.json({ rows: await trackingBoard() })
  } catch (err) {
    next(err)
  }
})

router.get("/available-assets", requireAuth, requirePermission("requisition.it_decide"), validate({ query: availableQuery }), async (req, res, next) => {
  try {
    res.json({ assets: await availableAssets(String(req.query.categoryId)) })
  } catch (err) {
    next(err)
  }
})

router.get("/", requireAuth, requirePermission(), validate({ query: listQuery }), async (req, res, next) => {
  try {
    const q = req.query as unknown as z.infer<typeof listQuery>
    res.json({ requisitions: await listRequisitions(me(req), q) })
  } catch (err) {
    next(err)
  }
})

router.post("/", requireAuth, requirePermission("requisition.create"), validate({ body: draftSchema }), async (req, res, next) => {
  try {
    res.status(201).json({ requisition: await createDraft(me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.get("/:id", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ requisition: await getRequisition(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.patch("/:id", requireAuth, requirePermission(), validate({ params: idParam, body: draftPatchSchema }), async (req, res, next) => {
  try {
    res.json({ requisition: await updateDraft(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/submit", requireAuth, requirePermission("requisition.create"), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ requisition: await submit(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/dept-decision", requireAuth, requirePermission(), validate({ params: idParam, body: deptDecisionSchema }), async (req, res, next) => {
  try {
    res.json({ requisition: await deptDecide(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/it-decision", requireAuth, requirePermission("requisition.it_decide"), validate({ params: idParam, body: itDecisionSchema }), async (req, res, next) => {
  try {
    res.json({ requisition: await itDecide(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/cancel", requireAuth, requirePermission(), validate({ params: idParam, body: cancelSchema }), async (req, res, next) => {
  try {
    res.json({ requisition: await cancel(id(req), me(req), req.body.note) })
  } catch (err) {
    next(err)
  }
})

router.get("/:id/letter.pdf", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    const v = await letterSource(id(req), me(req))
    const pdf = await renderPdf(renderLetterhead("Requisition", renderRequisitionLetter(v)))
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader("Content-Disposition", `inline; filename="${v.refNo}.pdf"`)
    res.send(pdf)
  } catch (err) {
    next(err)
  }
})

export default router
