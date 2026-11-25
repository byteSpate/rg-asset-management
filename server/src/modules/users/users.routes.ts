import { Router, type NextFunction, type Request, type Response } from "express"
import { z } from "zod"

import { guideHandler, templateHandler } from "../../core/import/import.http"
import { importUpload } from "../../core/import/import.upload"
import { isPermissionKey } from "../../core/permissions"
import { setOverride } from "../../core/permissions.service"
import { AppError } from "../../middleware/errorHandler"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { commitUserImport, previewUserImport, sendPendingInvites, USER_IMPORT_COLUMNS, userImportSamples } from "./users.import"
import { createUser, deactivateUser, getUser, listUsers, reactivateUser, resendInvite, updateUser } from "./users.service"
import { peopleDirectory } from "./users.directory"
import { createUserSchema, listUsersQuery, permissionBody, updateUserSchema } from "./users.validators"

const router = Router()
const admin = [requireAuth, requirePermission("user.manage")]
const idParam = z.object({ id: z.string().min(1) })

const h = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    await fn(req, res)
  } catch (err) {
    next(err)
  }
}

// Import routes first, so "/import/..." never matches "/:id".
router.get("/import/template", ...admin, templateHandler({ columns: USER_IMPORT_COLUMNS, sampleRows: userImportSamples, baseName: "users" }))
router.get("/import/guide", ...admin, guideHandler(USER_IMPORT_COLUMNS))
router.post("/import/preview", ...admin, importUpload, h(async (req, res) => {
  if (!req.file) throw new AppError(400, "Attach the file as 'file'")
  res.json(await previewUserImport(req.file.buffer, req.file.originalname))
}))
router.post("/import/commit", ...admin, importUpload, h(async (req, res) => {
  if (!req.file) throw new AppError(400, "Attach the file as 'file'")
  res.status(201).json(await commitUserImport(req.file.buffer, req.file.originalname, req.user!.sub))
}))
router.post("/invites/send-pending", ...admin, h(async (req, res) => {
  res.json(await sendPendingInvites(req.user!.sub))
}))

router.get("/directory", requireAuth, requirePermission("assignment.manage", "user.manage"), validate({ query: z.object({ q: z.string().max(80).default("") }) }), h(async (req, res) => {
  res.json({ people: await peopleDirectory(String(req.query.q ?? "")) })
}))

router.get("/", ...admin, validate({ query: listUsersQuery }), h(async (req, res) => {
  res.json({ users: await listUsers(req.query as never) })
}))
router.post("/", ...admin, validate({ body: createUserSchema }), h(async (req, res) => {
  res.status(201).json({ user: await createUser(req.body, req.user!.sub) })
}))
router.get("/:id", ...admin, validate({ params: idParam }), h(async (req, res) => {
  res.json({ user: await getUser(String(req.params.id)) })
}))
router.patch("/:id", ...admin, validate({ params: idParam, body: updateUserSchema }), h(async (req, res) => {
  res.json({ user: await updateUser(String(req.params.id), req.body, req.user!.sub) })
}))
router.post("/:id/deactivate", ...admin, validate({ params: idParam }), h(async (req, res) => {
  await deactivateUser(String(req.params.id), req.user!.sub)
  res.status(204).end()
}))
router.post("/:id/reactivate", ...admin, validate({ params: idParam }), h(async (req, res) => {
  await reactivateUser(String(req.params.id), req.user!.sub)
  res.status(204).end()
}))
router.post("/:id/resend-invite", ...admin, validate({ params: idParam }), h(async (req, res) => {
  await resendInvite(String(req.params.id), req.user!.sub)
  res.status(204).end()
}))
router.put("/:id/permissions/:key", ...admin, validate({ params: z.object({ id: z.string(), key: z.string() }), body: permissionBody }), h(async (req, res) => {
  const key = String(req.params.key)
  if (!isPermissionKey(key)) throw new AppError(404, "Unknown permission")
  await setOverride(String(req.params.id), key, req.body.granted, req.user!.sub)
  res.status(204).end()
}))

export default router
