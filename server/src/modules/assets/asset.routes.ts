import { Router, type Request, type Response } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { assetLabels, getAsset, labelsPdf, receiptLabels } from "./asset.service"

const idParam = z.object({ id: z.string().min(1) })
const me = (req: Request) => req.user!.sub
const LABEL_VIEWERS = ["asset.view_all", "receiving.manage", "qc.inspect"] as const

function sendPdf(res: Response, name: string, pdf: Buffer) {
  res.setHeader("Content-Type", "application/pdf")
  res.setHeader("Content-Disposition", `inline; filename="${name}.pdf"`)
  res.send(pdf)
}

/** Mounted at /api/assets. */
export const assetRoutes = Router()

assetRoutes.get("/:id", requireAuth, requirePermission(...LABEL_VIEWERS), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ asset: await getAsset(String(req.params.id), me(req)) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.get("/:id/label.pdf", requireAuth, requirePermission(...LABEL_VIEWERS), validate({ params: idParam }), async (req, res, next) => {
  try {
    const labels = await assetLabels(String(req.params.id), me(req))
    sendPdf(res, `label-${labels[0]!.tag}`, await labelsPdf(labels))
  } catch (err) {
    next(err)
  }
})

/** Mounted at /api/receipts, next to the receipt routes. */
export const receiptLabelRoutes = Router()

receiptLabelRoutes.get("/:id/labels.pdf", requireAuth, requirePermission(...LABEL_VIEWERS), validate({ params: idParam }), async (req, res, next) => {
  try {
    sendPdf(res, "labels", await labelsPdf(await receiptLabels(String(req.params.id), me(req))))
  } catch (err) {
    next(err)
  }
})
