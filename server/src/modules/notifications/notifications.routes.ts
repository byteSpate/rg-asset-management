import { Router, type NextFunction, type Request, type Response } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { listNotifications, markAllRead, markRead, unreadCount } from "./notifications.service"

const router = Router()
const signedIn = [requireAuth, requirePermission()]
const h = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    await fn(req, res)
  } catch (err) {
    next(err)
  }
}

const listQuery = z.object({
  unread: z.enum(["1", "0"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

router.get("/", ...signedIn, validate({ query: listQuery }), h(async (req, res) => {
  const q = req.query as unknown as z.infer<typeof listQuery>
  res.json({ notifications: await listNotifications(req.user!.sub, { unread: q.unread === "1", limit: q.limit }) })
}))
router.get("/unread-count", ...signedIn, h(async (req, res) => {
  res.json({ count: await unreadCount(req.user!.sub) })
}))
router.post("/read-all", ...signedIn, h(async (req, res) => {
  await markAllRead(req.user!.sub)
  res.status(204).end()
}))
router.post("/:id/read", ...signedIn, validate({ params: z.object({ id: z.string().min(1) }) }), h(async (req, res) => {
  await markRead(req.user!.sub, String(req.params.id))
  res.status(204).end()
}))

export default router
