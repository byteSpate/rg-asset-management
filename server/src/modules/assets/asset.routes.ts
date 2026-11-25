import { Router, type Request, type Response } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { inspectSchema } from "../qc/qc.validators"
import { assetLabels, clearNeedsCheck, correctAsset, getAsset, getAssetHistory, labelsPdf, listAssets, myItems, receiptLabels, recheck, requestRecheck, retire, setUsefulLife } from "./asset.service"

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

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["IN_STORE", "RESERVED", "IN_USE", "RETIRED"]).optional(),
  categoryId: z.string().min(1).optional(),
  holderId: z.string().min(1).optional(),
})
const id = (req: Request) => String(req.params.id)
const reason = z.string().trim().max(1000)

assetRoutes.get("/", requireAuth, requirePermission("asset.view_all"), validate({ query: listQuery }), async (req, res, next) => {
  try {
    res.json({ assets: await listAssets(me(req), listQuery.parse(req.query)) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.get("/mine", requireAuth, requirePermission(), async (req, res, next) => {
  try {
    res.json({ assets: await myItems(me(req)) })
  } catch (err) {
    next(err)
  }
})

/** Staff, or the item's holder (the service decides; others get 404). */
assetRoutes.get("/:id", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ asset: await getAsset(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.get("/:id/history", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ events: await getAssetHistory(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.post("/:id/useful-life", requireAuth, requirePermission("asset.useful_life"), validate({ params: idParam, body: z.object({ months: z.int().min(1).max(240) }) }), async (req, res, next) => {
  try {
    res.json({ asset: await setUsefulLife(id(req), me(req), req.body.months) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.post("/:id/retire", requireAuth, requirePermission("asset.retire"), validate({ params: idParam, body: z.object({ reason }) }), async (req, res, next) => {
  try {
    res.json({ asset: await retire(id(req), me(req), req.body.reason) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.post("/:id/correct", requireAuth, requirePermission("asset.manage"), validate({
  params: idParam,
  body: z.object({ field: z.enum(["serialNumber", "brand", "model", "location", "warrantyMonths"]), value: z.union([z.string().max(120), z.int(), z.null()]), reason }),
}), async (req, res, next) => {
  try {
    res.json({ asset: await correctAsset(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.post("/:id/recheck-request", requireAuth, requirePermission("asset.manage"), validate({ params: idParam }), async (req, res, next) => {
  try {
    res.json({ asset: await requestRecheck(id(req), me(req)) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.post("/:id/recheck", requireAuth, requirePermission("qc.inspect"), validate({ params: idParam, body: inspectSchema }), async (req, res, next) => {
  try {
    res.json({ asset: await recheck(id(req), me(req), req.body) })
  } catch (err) {
    next(err)
  }
})

assetRoutes.post("/:id/check", requireAuth, requirePermission("assignment.manage"), validate({ params: idParam, body: z.object({ condition: z.enum(["NEW", "GOOD", "FAIR", "DAMAGED"]), note: z.string().trim().max(1000).nullable().optional() }) }), async (req, res, next) => {
  try {
    res.json({ asset: await clearNeedsCheck(id(req), me(req), req.body) })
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
