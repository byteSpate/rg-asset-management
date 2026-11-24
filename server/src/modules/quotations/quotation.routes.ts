import { Router, type Request } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { addQuotation, attachQuotationFile, decideQuotation, listQuotations, quotationFileUrl, selectQuotation, submitSelection, updateQuotation } from "./quotation.service"
import { attachmentSchema, createQuotationSchema, decisionSchema, selectSchema, updateQuotationSchema } from "./quotation.validators"

const idParam = z.object({ id: z.string().min(1) })
const me = (req: Request) => req.user!.sub
const id = (req: Request) => String(req.params.id)

/** Mounted at /api/requisitions: the quotations of one requisition. */
export const requisitionQuotationRoutes = Router()

requisitionQuotationRoutes.get("/:id/quotations", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json(await listQuotations(id(req), me(req)))
  } catch (err) {
    next(err)
  }
})

requisitionQuotationRoutes.post("/:id/quotations", requireAuth, requirePermission("quotation.manage"), validate({ params: idParam, body: createQuotationSchema }), async (req, res, next) => {
  try {
    res.status(201).json({ quotation: await addQuotation(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

requisitionQuotationRoutes.post("/:id/quotations/submit", requireAuth, requirePermission("quotation.manage"), validate({ params: idParam }), async (req, res, next) => {
  try {
    await submitSelection(id(req), me(req))
    res.status(204).end()
  } catch (err) {
    next(err)
  }
})

requisitionQuotationRoutes.post("/:id/quotation-decision", requireAuth, requirePermission("quotation.approve"), validate({ params: idParam, body: decisionSchema }), async (req, res, next) => {
  try {
    await decideQuotation(id(req), me(req), req.body)
    res.status(204).end()
  } catch (err) {
    next(err)
  }
})

/** Mounted at /api/quotations. */
export const quotationRoutes = Router()

quotationRoutes.patch("/:id", requireAuth, requirePermission("quotation.manage"), validate({ params: idParam, body: updateQuotationSchema }), async (req, res, next) => {
  try {
    res.json({ quotation: await updateQuotation(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

quotationRoutes.post("/:id/select", requireAuth, requirePermission("quotation.manage"), validate({ params: idParam, body: selectSchema }), async (req, res, next) => {
  try {
    res.json({ quotation: await selectQuotation(id(req), me(req), req.body.note) })
  } catch (err) {
    next(err)
  }
})

quotationRoutes.post("/:id/attachment", requireAuth, requirePermission("quotation.manage"), validate({ params: idParam, body: attachmentSchema }), async (req, res, next) => {
  try {
    res.json({ quotation: await attachQuotationFile(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

quotationRoutes.get("/:id/attachment-url", requireAuth, requirePermission("price.view"), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json(await quotationFileUrl(id(req), me(req)))
  } catch (err) {
    next(err)
  }
})
