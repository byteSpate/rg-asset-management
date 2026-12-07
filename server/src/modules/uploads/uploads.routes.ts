import { Router } from "express"
import multer from "multer"
import { z } from "zod"

import { ATTACHMENT_KINDS, signUpload, usesLocalStorage } from "../../core/media"
import { LOCAL_MAX_BYTES, localDir, openLocalFile, storeLocalFile, verifyLocalDelivery } from "../../core/media.local"
import { AppError } from "../../middleware/errorHandler"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"

const router = Router()

/** Owner checks are added by each phase's "record the attachment" step (D-21); signing alone stores nothing. */
router.post(
  "/sign",
  requireAuth,
  requirePermission(),
  validate({ body: z.object({ kind: z.enum(ATTACHMENT_KINDS), ownerId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/) }) }),
  (req, res, next) => {
    try {
      res.json(signUpload(req.body.kind, req.body.ownerId, req.user!.sub))
    } catch (err) {
      next(err)
    }
  }
)

/**
 * Local file storage (MEDIA_DRIVER=local, development and demos only): the browser posts the file
 * here instead of to Cloudinary, and opens it again through a five-minute link.
 */
const localUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LOCAL_MAX_BYTES, files: 1 } }).single("file")
const localFields = z.object({
  timestamp: z.coerce.number().int(),
  signature: z.string().min(1).max(200),
  folder: z.string().min(1).max(300),
  public_id: z.string().min(1).max(100),
  allowed_formats: z.string().min(1).max(100),
})

router.post("/local", requireAuth, requirePermission(), (req, res, next) => {
  if (!usesLocalStorage()) return next(new AppError(404, "Not found"))
  localUpload(req, res, (err) => {
    if (err) return next(err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE" ? new AppError(400, "The file is larger than 15 MB.") : err)
    void (async () => {
      try {
        if (!req.file) throw new AppError(400, "Choose a file to upload.")
        const f = localFields.parse(req.body)
        const stored = await storeLocalFile(
          localDir(),
          { timestamp: f.timestamp, signature: f.signature, folder: f.folder, publicId: f.public_id, allowedFormats: f.allowed_formats },
          req.file,
          req.user!.sub
        )
        res.status(201).json({ public_id: stored.publicId, bytes: stored.bytes, format: stored.format })
      } catch (e) {
        next(e)
      }
    })()
  })
})

/** The token is the permission, like a Cloudinary signed link: valid for five minutes, one file. */
router.get("/local/file", async (req, res, next) => {
  try {
    if (!usesLocalStorage()) throw new AppError(404, "Not found")
    const { publicId, format } = verifyLocalDelivery(String(req.query.token ?? ""))
    const file = await openLocalFile(localDir(), publicId, format)
    res.setHeader("Content-Type", file.contentType)
    res.setHeader("Content-Disposition", "inline")
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Cache-Control", "private, no-store")
    // The path is built and checked by openLocalFile; the storage folder itself starts with a dot.
    res.sendFile(file.path, { dotfiles: "allow" })
  } catch (err) {
    next(err)
  }
})

export default router
