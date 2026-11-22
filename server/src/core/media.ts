import { randomUUID } from "node:crypto"

import { v2 as cloudinary } from "cloudinary"

import { env } from "../config/env"
import { AppError } from "../middleware/errorHandler"

/** What a file is for. Each later phase checks the owner record before serving it (D-21). */
export const ATTACHMENT_KINDS = ["PHOTO", "INVOICE", "QUOTATION", "PO_PDF", "CONDITION_OUT", "CONDITION_IN", "QC_PHOTO", "LETTER_PDF"] as const
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number]

const RAW_KINDS: ReadonlySet<AttachmentKind> = new Set(["PO_PDF", "LETTER_PDF"])

export function isMediaConfigured(): boolean {
  return Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET)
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
  resourceType: "image" | "raw"
}

/**
 * Lets the browser upload straight to Cloudinary (D-30: Vercel caps request
 * bodies at 4.5 MB and phone photos are bigger). Authenticated type, as in
 * HRMS, so nothing is publicly reachable without a signed URL.
 */
export function signUpload(kind: AttachmentKind, ownerId: string): SignedUpload {
  const c = configured()
  const timestamp = Math.floor(Date.now() / 1000)
  const folder = `rg-assets/${kind.toLowerCase()}/${ownerId}`
  const publicId = randomUUID()
  const signature = c.utils.api_sign_request({ timestamp, folder, public_id: publicId, type: "authenticated" }, env.CLOUDINARY_API_SECRET!)
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME!,
    apiKey: env.CLOUDINARY_API_KEY!,
    timestamp,
    signature,
    folder,
    publicId,
    type: "authenticated",
    resourceType: RAW_KINDS.has(kind) ? "raw" : "image",
  }
}

export const DELIVERY_URL_TTL_SECONDS = 300

/** A 5-minute download URL (HRMS signedDocumentUrl): private_download_url works on every Cloudinary plan. */
export function signedDeliveryUrl(publicId: string, format: string, resourceType: "image" | "raw" = "image"): { url: string; expiresAt: string } {
  const c = configured()
  const expires = Math.floor(Date.now() / 1000) + DELIVERY_URL_TTL_SECONDS
  const url = c.utils.private_download_url(publicId, format, { type: "authenticated", resource_type: resourceType, expires_at: expires })
  return { url, expiresAt: new Date(expires * 1000).toISOString() }
}
