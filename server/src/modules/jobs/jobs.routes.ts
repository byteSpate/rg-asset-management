import { timingSafeEqual } from "node:crypto"

import { Router } from "express"

import { env } from "../../config/env"
import { getJob, registerJob } from "../../core/jobs"
import { setSetting } from "../../core/settings.service"
import { runManagementDigest, runStuckDigest, runUsefulLifeEnding, runWarrantyReminders } from "../reminders/reminders"

/**
 * Vercel Cron calls GET /api/jobs/<name> with `Authorization: Bearer $CRON_SECRET`.
 * UTC schedules: 09:00 Dhaka = "0 3 * * *". Every job must be idempotent —
 * Vercel may deliver a run twice.
 */
registerJob("heartbeat", async () => {
  const at = new Date().toISOString()
  await setSetting("jobs.lastHeartbeat", at, "cron")
  return { summary: `heartbeat at ${at}` }
})

registerJob("warranty-reminders", () => runWarrantyReminders())
registerJob("useful-life-ending", () => runUsefulLifeEnding())
registerJob("stuck-digest", () => runStuckDigest())
registerJob("management-digest", () => runManagementDigest())

function authorised(header: string | undefined): boolean {
  const secret = env.CRON_SECRET
  if (!secret || !header?.startsWith("Bearer ")) return false
  const given = Buffer.from(header.slice(7))
  const want = Buffer.from(secret)
  return given.length === want.length && timingSafeEqual(given, want)
}

const router = Router()

router.get("/:name", async (req, res, next) => {
  try {
    if (!authorised(req.headers.authorization)) {
      res.status(401).json({ error: "Not authorised" })
      return
    }
    const job = getJob(String(req.params.name))
    if (!job) {
      res.status(404).json({ error: "Unknown job" })
      return
    }
    const started = Date.now()
    const { summary } = await job()
    res.json({ name: req.params.name, summary, ms: Date.now() - started })
  } catch (err) {
    next(err)
  }
})

export default router
