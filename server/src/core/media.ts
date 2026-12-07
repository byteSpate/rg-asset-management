import { randomUUID } from "node:crypto"

import { v2 as cloudinary } from "cloudinary"

import { env } from "../config/env"
import { AppError } from "../middleware/errorHandler"
import { LOCAL_UPLOAD_PATH, localDeliveryUrl, localUploadSignature } from "./media.local"

/** What a file is for. Each later phase checks the owner record before serving it (D-21). */
export const ATTACHMENT_KINDS = ["PHOTO", "INVOICE", "QUOTATION", "PO_PDF", "CONDITION_OUT", "CONDITION_IN", "QC_PHOTO", "LETTER_PDF"] as const
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number]

const RAW_KINDS: ReadonlySet<AttachmentKind> = new Set(["PO_PDF", "LETTER_PDF"])

const IMAGES = "jpg,jpeg,png,webp,heic"
/** Signed into every upload, so a signature can't be reused for HTML, SVG, video or other files (review #6). */
export const ALLOWED_FORMATS: Record<AttachmentKind, string> = {
  PHOTO: IMAGES,
  CONDITION_OUT: IMAGES,
  CONDITION_IN: IMAGES,
  QC_PHOTO: IMAGES,
  INVOICE: `${IMAGES},pdf`,
  QUOTATION: `${IMAGES},pdf`,
  PO_PDF: "pdf",
  LETTER_PDF: "pdf",
}

/** MEDIA_DRIVER=local keeps files on this machine's disk (development and demos only; see media.local.ts). */
export function usesLocalStorage(): boolean {
  return env.MEDIA_DRIVER === "local"
}

export function isMediaConfigured(): boolean {
  return usesLocalStorage() || Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET)
}

function configured() {
  if (!isMediaConfigured()) throw new AppError(503, "File storage is not configured on this server")
  cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET, secure: true })
  return cloudinary
}

export interface SignedUpload {
  cloudName: string
  apiKey: string
  timestamp: number
  signature: string
  folder: string
  publicId: string
  type: "authenticated"
  allowedFormats: string
  resourceType: "image" | "raw"
}

/**
 * Lets the browser upload straight to Cloudinary (D-30: Vercel caps request
 * bodies at 4.5 MB and phone photos are bigger). Authenticated type, as in
 * HRMS, so nothing is publicly reachable without a signed URL.
 */
/** What the browser needs to upload to this server's own disk instead of Cloudinary. */
export interface LocalSignedUpload {
  uploadUrl: string
  timestamp: number
  signature: string
  folder: string
  publicId: string
  allowedFormats: string
}

export function signUpload(kind: AttachmentKind, ownerId: string, uploaderId: string): SignedUpload | LocalSignedUpload {
  if (usesLocalStorage()) {
    const base = { timestamp: Math.floor(Date.now() / 1000), folder: `rg-assets/${kind.toLowerCase()}/${ownerId}/${uploaderId}`, publicId: randomUUID(), allowedFormats: ALLOWED_FORMATS[kind] }
    return { uploadUrl: LOCAL_UPLOAD_PATH, ...base, signature: localUploadSignature(base) }
  }
  const c = configured()
  const timestamp = Math.floor(Date.now() / 1000)
  // The uploader is part of the folder, so the later "record this attachment"
  // step (P1+) can check publicId's folder against the caller and the owner (D-21).
  const folder = `rg-assets/${kind.toLowerCase()}/${ownerId}/${uploaderId}`
  const publicId = randomUUID()
  const allowedFormats = ALLOWED_FORMATS[kind]
  const signature = c.utils.api_sign_request(
    { timestamp, folder, public_id: publicId, type: "authenticated", allowed_formats: allowedFormats },
    env.CLOUDINARY_API_SECRET!
  )
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME!,
    apiKey: env.CLOUDINARY_API_KEY!,
    timestamp,
    signature,
    folder,
    publicId,
    type: "authenticated",
    allowedFormats,
    resourceType: RAW_KINDS.has(kind) ? "raw" : "image",
  }
}

export const DELIVERY_URL_TTL_SECONDS = 300

/** A 5-minute download URL (HRMS signedDocumentUrl): private_download_url works on every Cloudinary plan. */
export function signedDeliveryUrl(publicId: string, format: string, resourceType: "image" | "raw" = "image"): { url: string; expiresAt: string } {
  if (usesLocalStorage()) return localDeliveryUrl(publicId, format)
  const c = configured()
  const expires = Math.floor(Date.now() / 1000) + DELIVERY_URL_TTL_SECONDS
  const url = c.utils.private_download_url(publicId, format, { type: "authenticated", resource_type: resourceType, expires_at: expires })
  return { url, expiresAt: new Date(expires * 1000).toISOString() }
}
