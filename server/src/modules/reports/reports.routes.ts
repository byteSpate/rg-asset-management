import { Router, type Request } from "express"
import { z } from "zod"

import prisma from "../../config/prisma"
import { renderPdf } from "../../core/pdf"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { reportHtml, reportXlsx } from "./reports.render"
import { REPORT_KEYS, runReport, type ReportKey } from "./reports.service"

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => {
  const t = new Date(`${d}T00:00:00Z`)
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d
}, "Pick a real date.")
export const reportQuerySchema = z.object({
  format: z.enum(["json", "xlsx", "pdf"]).default("json"),
  categoryId: z.string().min(1).optional(),
  status: z.enum(["IN_STORE", "RESERVED", "IN_USE", "RETIRED"]).optional(),
  departmentId: z.string().min(1).optional(),
  holderId: z.string().min(1).optional(),
  days: z.coerce.number().int().min(1).max(730).optional(),
  from: ymd.optional(),
  to: ymd.optional(),
})
const me = (req: Request) => req.user!.sub

/** Mounted at /api/reports. Permissions per report are checked in runReport (D-20). */
const router = Router()

router.get("/:key", requireAuth, requirePermission("report.view"), validate({ params: z.object({ key: z.enum(REPORT_KEYS) }), query: reportQuerySchema }), async (req, res, next) => {
  try {
    const { format, ...filters } = reportQuerySchema.parse(req.query)
    const table = await runReport(req.params.key as ReportKey, filters, me(req))
    if (format === "json") {
      res.json({ report: table })
      return
    }
    const who = await prisma.user.findUnique({ where: { id: me(req) }, select: { fullName: true } })
    const meta = { generatedAt: new Date(), generatedBy: who?.fullName ?? "Unknown" }
    const name = `${table.key}-${new Date().toISOString().slice(0, 10)}`
    if (format === "xlsx") {
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      res.setHeader("Content-Disposition", `attachment; filename="${name}.xlsx"`)
      res.send(await reportXlsx(table, meta))
      return
    }
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader("Content-Disposition", `inline; filename="${name}.pdf"`)
    res.send(await renderPdf(reportHtml(table, meta), { format: "A4", landscape: true, printBackground: true, margin: { top: "14mm", right: "14mm", bottom: "16mm", left: "14mm" } }))
  } catch (err) {
    next(err)
  }
})

export default router
