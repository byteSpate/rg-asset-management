import { Router, type Request } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { decidePo, getPo, listPos, poPdf, reopenQuotes, resendPo, sendPo, submitPo, updatePo } from "./po.service"
import { decisionSchema, listPoQuery, noteSchema, updatePoSchema } from "./po.validators"

const router = Router()
const idParam = z.object({ id: z.string().min(1) })
const me = (req: Request) => req.user!.sub
const id = (req: Request) => String(req.params.id)

router.get("/", requireAuth, requirePermission("price.view"), validate({ query: listPoQuery }), async (req, res, next) => {
  try {
    res.json({ purchaseOrders: await listPos(me(req), req.query as z.infer<typeof listPoQuery>) })
  } catch (err) {
    next(err)
  }
})

router.get("/:id", requireAuth, requirePermission("price.view"), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ purchaseOrder: await getPo(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.get("/:id/pdf", requireAuth, requirePermission("price.view"), validate({ params: idParam }), async (req, res, next) => {
  try {
    const { poNo, pdf } = await poPdf(id(req), me(req))
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader("Content-Disposition", `inline; filename="${poNo}.pdf"`)
    res.send(pdf)
  } catch (err) {
    next(err)
  }
})

router.patch("/:id", requireAuth, requirePermission("po.manage"), validate({ params: idParam, body: updatePoSchema }), async (req, res, next) => {
  try {
    res.json({ purchaseOrder: await updatePo(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/submit", requireAuth, requirePermission("po.manage"), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ purchaseOrder: await submitPo(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/decision", requireAuth, requirePermission("po.approve"), validate({ params: idParam, body: decisionSchema }), async (req, res, next) => {
  try {
    res.json({ purchaseOrder: await decidePo(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/send", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    const r = await sendPo(id(req), me(req), "SEND")
    res.json({ ...r, purchaseOrder: await getPo(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/resend", requireAuth, requirePermission("po.manage"), validate({ params: idParam, body: noteSchema }), async (req, res, next) => {
  try {
    const r = await resendPo(id(req), me(req), req.body.note ?? "")
    res.json({ ...r, purchaseOrder: await getPo(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

router.post("/:id/reopen-quotes", requireAuth, requirePermission("po.manage"), validate({ params: idParam, body: noteSchema }), async (req, res, next) => {
  try {
    res.json({ purchaseOrder: await reopenQuotes(id(req), me(req), req.body.note ?? "") })
  } catch (err) {
    next(err)
  }
})

export default router
