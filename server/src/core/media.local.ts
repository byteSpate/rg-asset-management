import { createHmac, timingSafeEqual } from "node:crypto"
import { mkdir, stat, writeFile } from "node:fs/promises"
import path from "node:path"

import { env } from "../config/env"
import { AppError } from "../middleware/errorHandler"

/**
 * Local file storage for development and demos on one machine: the same flow as
 * Cloudinary (sign, upload, short-lived download link), with the files on disk.
 * Switched on with MEDIA_DRIVER=local; refused in production (see config/env).
 */
export const LOCAL_UPLOAD_PATH = "/api/uploads/local"
export const LOCAL_MAX_BYTES = 15 * 1024 * 1024
const SIGNATURE_MAX_AGE_SECONDS = 10 * 60
const DELIVERY_TTL_SECONDS = 300

const FOLDER = /^rg-assets\/[a-z_]+\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}$/
const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", pdf: "application/pdf",
}

export interface LocalUploadFields {
  timestamp: number
  signature: string
  folder: string
  publicId: string
  allowedFormats: string
}

export function localDir(): string {
  return path.resolve(env.MEDIA_LOCAL_DIR ?? ".local-media")
}

/** One key for both uploads and links, derived from the server's own secret, never sent anywhere. */
function mac(parts: (string | number)[]): string {
  return createHmac("sha256", `media-local:${env.JWT_ACCESS_SECRET}`).update(parts.join("\n")).digest("base64url")
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function localUploadSignature(f: Omit<LocalUploadFields, "signature">): string {
  return mac(["upload", f.timestamp, f.folder, f.publicId, f.allowedFormats])
}

/** Throws unless the fields were signed by this server, recently, for this uploader. */
export function verifyLocalUpload(f: LocalUploadFields, uploaderId: string, now = Date.now()): void {
  if (!FOLDER.test(f.folder) || !PUBLIC_ID.test(f.publicId)) throw new AppError(400, "This upload is not valid.")
  if (!same(localUploadSignature(f), f.signature)) throw new AppError(400, "This upload is not valid.")
  if (Math.abs(now / 1000 - f.timestamp) > SIGNATURE_MAX_AGE_SECONDS) throw new AppError(400, "This upload has expired. Try again.")
  // The folder ends with the person it was signed for.
  if (f.folder.split("/")[3] !== uploaderId) throw new AppError(403, "This upload was signed for someone else.")
}

/** Does the start of the file look like the type its name claims? Stops a web page posing as a photo. */
function looksLike(format: string, b: Buffer): boolean {
  switch (format) {
    case "jpg": case "jpeg": return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
    case "png": return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    case "webp": return b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"
    case "heic": return b.subarray(4, 8).toString("latin1") === "ftyp"
    case "pdf": return b.subarray(0, 5).toString("latin1") === "%PDF-"
    default: return false
  }
}

export async function storeLocalFile(
  dir: string,
  f: LocalUploadFields,
  file: { buffer: Buffer; originalname: string },
  uploaderId: string
): Promise<{ publicId: string; bytes: number; format: string }> {
  verifyLocalUpload(f, uploaderId)
  const format = path.extname(file.originalname).slice(1).toLowerCase()
  if (!f.allowedFormats.split(",").includes(format) || !CONTENT_TYPES[format]) throw new AppError(400, `This kind of file isn't allowed here (${f.allowedFormats.replace(/,/g, ", ")}).`)
  if (file.buffer.length === 0 || file.buffer.length > LOCAL_MAX_BYTES) throw new AppError(400, "The file is empty or larger than 15 MB.")
  if (!looksLike(format, file.buffer)) throw new AppError(400, `This file is not really a ${format.toUpperCase()}.`)
  const target = resolveInside(dir, f.folder, `${f.publicId}.${format}`)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, file.buffer, { flag: "wx" })
  return { publicId: `${f.folder}/${f.publicId}`, bytes: file.buffer.length, format }
}

/** The path under `dir`, or 400. Folder names are already checked; this is the second lock. */
function resolveInside(dir: string, ...parts: string[]): string {
  const base = path.resolve(dir)
  const target = path.resolve(base, ...parts)
  if (!target.startsWith(base + path.sep)) throw new AppError(400, "This upload is not valid.")
  return target
}

export function localDeliveryUrl(publicId: string, format: string, now = Date.now()): { url: string; expiresAt: string } {
  const expires = Math.floor(now / 1000) + DELIVERY_TTL_SECONDS
  const body = Buffer.from(JSON.stringify({ p: publicId, f: format, e: expires })).toString("base64url")
  const token = `${body}.${mac(["file", body])}`
  return { url: `${LOCAL_UPLOAD_PATH}/file?token=${encodeURIComponent(token)}`, expiresAt: new Date(expires * 1000).toISOString() }
}

export function verifyLocalDelivery(token: string, now = Date.now()): { publicId: string; format: string } {
  const [body, sig] = token.split(".")
  if (!body || !sig || !same(mac(["file", body]), sig)) throw new AppError(403, "This link is not valid.")
  let data: { p?: unknown; f?: unknown; e?: unknown }
  try { data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) } catch { throw new AppError(403, "This link is not valid.") }
  if (typeof data.p !== "string" || typeof data.f !== "string" || typeof data.e !== "number") throw new AppError(403, "This link is not valid.")
  if (data.e * 1000 < now) throw new AppError(403, "This link has expired. Open the file again.")
  return { publicId: data.p, format: data.f }
}

export async function openLocalFile(dir: string, publicId: string, format: string): Promise<{ path: string; contentType: string }> {
  const contentType = CONTENT_TYPES[format]
  const parts = publicId.split("/")
  if (!contentType || parts.length !== 5 || !FOLDER.test(parts.slice(0, 4).join("/")) || !PUBLIC_ID.test(parts[4]!)) throw new AppError(404, "File not found")
  const target = resolveInside(dir, ...parts.slice(0, 4), `${parts[4]}.${format}`)
  try { await stat(target) } catch { throw new AppError(404, "File not found") }
  return { path: target, contentType }
}
