import type { NextFunction, Request, Response } from "express"
import multer from "multer"

import { AppError } from "../../middleware/errorHandler"

/** Import sheets are small; 2 MB keeps them far under Vercel's 4.5 MB body limit. */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMPORT_MAX_BYTES, files: 1 } }).single("file")

export function importUpload(req: Request, res: Response, next: NextFunction) {
  upload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return next(new AppError(413, "This file is larger than 2 MB"))
    }
    return next(err)
  })
}
