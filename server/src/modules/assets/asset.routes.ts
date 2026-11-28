import { Router, type Request, type Response } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { inspectSchema } from "../qc/qc.validators"
import { dhakaDateKey } from "../../core/clock"
import { escapeHtml as e, renderLetterhead, renderPdf } from "../../core/pdf"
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
  unconfirmed: z.enum(["1"]).transform(() => true).optional(),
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

/** Report 7: one item's history, printable (the item page prints too). */
assetRoutes.get("/:id/history.pdf", requireAuth, requirePermission(), validate({ params: idParam }), async (req, res, next) => {
  try {
    const [asset, events] = await Promise.all([getAsset(id(req), me(req)), getAssetHistory(id(req), me(req))])
    const rows = events.map((ev) => `<tr><td>${e(dhakaDateKey(new Date(ev.at)))}</td><td>${e(ev.title)}${ev.detail ? `<br><span style="color:#5b6475">${e(ev.detail)}</span>` : ""}</td><td>${e(ev.actorName ?? "")}</td></tr>`).join("")
    const facts = [["Item", asset.name], ["Category", asset.categoryName], ["Serial no.", asset.serialNumber ?? "—"], ["Status", asset.status], ["Held by", asset.holder ? `${asset.holder.fullName} (${asset.holder.idCode})` : "Nobody (in the store)"], ["Warranty ends", asset.warrantyEnd ?? "—"]]
    const body = `<table style="width:100%;font-size:9pt;margin-bottom:12px">${facts.map(([k, v]) => `<tr><td style="color:#5b6475;width:30%">${e(k!)}</td><td>${e(v!)}</td></tr>`).join("")}</table>
      <table style="width:100%;border-collapse:collapse;font-size:9pt"><thead><tr><th align="left">Date</th><th align="left">What happened</th><th align="left">By</th></tr></thead><tbody>${rows}</tbody></table>`
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader("Content-Disposition", `inline; filename="${asset.assetTag}-history.pdf"`)
    res.send(await renderPdf(renderLetterhead(`${asset.assetTag} history`, body), { format: "A4", printBackground: true, margin: { top: "14mm", right: "14mm", bottom: "16mm", left: "14mm" } }))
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
