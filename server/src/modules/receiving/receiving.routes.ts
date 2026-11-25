import { Router, type Request } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { getReceipt, listAwaitingDelivery, receive, receiptInvoiceUrl, receiveForm } from "./receiving.service"
import { receiveSchema } from "./receiving.validators"

const idParam = z.object({ id: z.string().min(1) })
const poParam = z.object({ poId: z.string().min(1) })
const me = (req: Request) => req.user!.sub

/** Mounted at /api/receiving: POs the Store is waiting on, and recording a delivery. */
export const receivingRoutes = Router()

receivingRoutes.get("/", requireAuth, requirePermission("receiving.manage"), async (req, res, next) => {
  try {
    res.json({ orders: await listAwaitingDelivery(me(req)) })
  } catch (err) {
    next(err)
  }
})

receivingRoutes.get("/po/:poId", requireAuth, requirePermission("receiving.manage"), validate({ params: poParam }), async (req, res, next) => {
  try {
    res.json({ order: await receiveForm(String(req.params.poId), me(req)) })
  } catch (err) {
    next(err)
  }
})

receivingRoutes.post("/po/:poId", requireAuth, requirePermission("receiving.manage"), validate({ params: poParam, body: receiveSchema }), async (req, res, next) => {
  try {
    res.status(201).json({ receipt: await receive(String(req.params.poId), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

/** Mounted at /api/receipts. */
export const receiptRoutes = Router()

receiptRoutes.get("/:id", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ receipt: await getReceipt(String(req.params.id), me(req)) })
  } catch (err) {
    next(err)
  }
})

receiptRoutes.get("/:id/invoice-url", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json(await receiptInvoiceUrl(String(req.params.id), me(req)))
  } catch (err) {
    next(err)
  }
})
