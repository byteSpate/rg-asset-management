import { Router } from "express"
import { z } from "zod"

import prisma from "../../config/prisma"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { reportXlsx } from "../reports/reports.render"
import { vendorsTable } from "./vendors.export"
import { createVendor, listVendors, updateVendor } from "./vendors.service"
import { createVendorSchema, listVendorsQuery, updateVendorSchema } from "./vendors.validators"

const router = Router()
const idParam = z.object({ id: z.string().min(1) })

router.get("/", requireAuth, requirePermission("vendor.view"), validate({ query: listVendorsQuery }), async (req, res, next) => {
  try {
    res.json({ vendors: await listVendors({ all: req.query.all === "1", q: typeof req.query.q === "string" ? req.query.q : undefined }) })
  } catch (err) {
    next(err)
  }
})

/** The whole list (active and inactive) as an Excel file. */
router.get("/export", requireAuth, requirePermission("vendor.view"), async (req, res, next) => {
  try {
    const table = vendorsTable(await listVendors({ all: true }))
    const who = await prisma.user.findUnique({ where: { id: req.user!.sub }, select: { fullName: true } })
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    res.setHeader("Content-Disposition", `attachment; filename="vendors-${new Date().toISOString().slice(0, 10)}.xlsx"`)
    res.send(await reportXlsx(table, { generatedAt: new Date(), generatedBy: who?.fullName ?? "Unknown" }))
  } catch (err) {
    next(err)
  }
})

router.post("/", requireAuth, requirePermission("vendor.manage"), validate({ body: createVendorSchema }), async (req, res, next) => {
  try {
    res.status(201).json({ vendor: await createVendor(req.body, req.user!.sub) })
  } catch (err) {
    next(err)
  }
})

router.patch("/:id", requireAuth, requirePermission("vendor.manage"), validate({ params: idParam, body: updateVendorSchema }), async (req, res, next) => {
  try {
    res.json({ vendor: await updateVendor(String(req.params.id), req.body, req.user!.sub) })
  } catch (err) {
    next(err)
  }
})

export default router
