import { v2 as cloudinary } from "cloudinary"
import { beforeEach, describe, expect, it } from "vitest"

import { env } from "../config/env"
import { signUpload as sign, type SignedUpload } from "./media"

/** These tests are about Cloudinary signing; local storage has its own file. */
const signUpload = (...a: Parameters<typeof sign>) => sign(...a) as SignedUpload

const SECRET = "cloud-secret-123"
// MEDIA_DRIVER is cleared so a developer's local .env (MEDIA_DRIVER=local) can't change what these tests check.
beforeEach(() => Object.assign(env, { MEDIA_DRIVER: undefined, CLOUDINARY_CLOUD_NAME: "rg", CLOUDINARY_API_KEY: "key", CLOUDINARY_API_SECRET: SECRET }))

describe("signUpload", () => {
  it("returns a signature that verifies with the API secret, in the kind/owner folder", () => {
    const s = signUpload("INVOICE", "grn1", "user7")
    expect(s.folder).toBe("rg-assets/invoice/grn1/user7")
    expect(s.cloudName).toBe("rg")
    expect(s.publicId).toMatch(/^[0-9a-f-]{36}$/)
    expect(cloudinary.utils.api_sign_request({ timestamp: s.timestamp, folder: s.folder, public_id: s.publicId, type: "authenticated", allowed_formats: s.allowedFormats }, SECRET)).toBe(s.signature)
  })
  it("uses the raw resource type for PDFs and image for photos", () => {
    expect(signUpload("PO_PDF", "po1", "u").resourceType).toBe("raw")
    expect(signUpload("PHOTO", "a1", "u").resourceType).toBe("image")
  })
  it("refuses with 503 when Cloudinary isn't configured", () => {
    Object.assign(env, { CLOUDINARY_API_SECRET: undefined })
    expect(() => signUpload("PHOTO", "a1", "u")).toThrow(expect.objectContaining({ statusCode: 503 }))
  })
  it("signs the allowed formats per kind (review #6): photos are images only, invoices may be PDF", () => {
    expect(signUpload("PHOTO", "a1", "u").allowedFormats).toBe("jpg,jpeg,png,webp,heic")
    expect(signUpload("INVOICE", "g1", "u").allowedFormats).toBe("jpg,jpeg,png,webp,heic,pdf")
    expect(signUpload("PO_PDF", "p1", "u").allowedFormats).toBe("pdf")
  })
})
