import { Router } from "express"

import { DHAKA_TZ } from "../../core/clock"
import { renderLetterhead, renderPdf } from "../../core/pdf"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"

const router = Router()

router.get("/", (_req, res) => {
  res.json({ ok: true })
})

/** Proves Chromium runs inside the deployed function (P0 smoke test). */
router.get("/pdf", requireAuth, requirePermission("settings.manage"), async (_req, res, next) => {
  try {
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: DHAKA_TZ, dateStyle: "medium", timeStyle: "short" }).format(new Date())
    const pdf = await renderPdf(renderLetterhead("PDF check", `<p>Generated ${when} (Dhaka).</p>`))
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader("Content-Disposition", 'inline; filename="pdf-check.pdf"')
    res.send(pdf)
  } catch (err) {
    next(err)
  }
})

export default router
