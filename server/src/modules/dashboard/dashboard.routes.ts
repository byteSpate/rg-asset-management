import { Router } from "express"

import { healthMessages, settingsHealth } from "../../core/settings.health"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { summaryFor } from "./dashboard.summary"
import { collectWaiting, registerWaitingProvider } from "./dashboard.waiting"

// P0 provider: whoever can change settings sees setup gaps on their home.
registerWaitingProvider(async ({ access }) => {
  if (!access.permissions.has("settings.manage")) return []
  const now = new Date().toISOString()
  return healthMessages(await settingsHealth()).map((title, i) => ({
    kind: "SETUP",
    refNo: `SETUP-${i + 1}`,
    title,
    stageLabel: "Setup",
    since: now,
    href: "/admin/users",
  }))
})

const router = Router()

router.get("/waiting", requireAuth, requirePermission(), async (req, res, next) => {
  try {
    res.json({ items: await collectWaiting({ userId: req.user!.sub, access: req.access! }) })
  } catch (err) {
    next(err)
  }
})

router.get("/summary", requireAuth, requirePermission(), async (req, res, next) => {
  try {
    res.json({ cards: await summaryFor(req.user!.sub, req.access!.permissions) })
  } catch (err) {
    next(err)
  }
})

router.get("/charts", requireAuth, requirePermission("report.view"), async (req, res, next) => {
  try {
    const { dashboardCharts } = await import("../reports/charts")
    res.json({ charts: await dashboardCharts(req.user!.sub) })
  } catch (err) {
    next(err)
  }
})

export default router
