import { v2 as cloudinary } from "cloudinary"
import { beforeEach, describe, expect, it } from "vitest"

import { env } from "../config/env"
import { signUpload } from "./media"

const SECRET = "cloud-secret-123"
beforeEach(() => Object.assign(env, { CLOUDINARY_CLOUD_NAME: "rg", CLOUDINARY_API_KEY: "key", CLOUDINARY_API_SECRET: SECRET }))

describe("signUpload", () => {
  it("returns a signature that verifies with the API secret, in the kind/owner folder", () => {
    const s = signUpload("INVOICE", "grn1")
    expect(s.folder).toBe("rg-assets/invoice/grn1")
    expect(s.cloudName).toBe("rg")
    expect(s.publicId).toMatch(/^[0-9a-f-]{36}$/)
    expect(cloudinary.utils.api_sign_request({ timestamp: s.timestamp, folder: s.folder, public_id: s.publicId, type: "authenticated" }, SECRET)).toBe(s.signature)
  })
  it("uses the raw resource type for PDFs and image for photos", () => {
    expect(signUpload("PO_PDF", "po1").resourceType).toBe("raw")
    expect(signUpload("PHOTO", "a1").resourceType).toBe("image")
  })
  it("refuses with 503 when Cloudinary isn't configured", () => {
    Object.assign(env, { CLOUDINARY_API_SECRET: undefined })
    expect(() => signUpload("PHOTO", "a1")).toThrow(expect.objectContaining({ statusCode: 503 }))
  })
})
