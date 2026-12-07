import { mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { env } from "../config/env"
import { isMediaConfigured, signUpload, signedDeliveryUrl, type LocalSignedUpload } from "./media"
import { LOCAL_UPLOAD_PATH, openLocalFile, storeLocalFile, verifyLocalDelivery, verifyLocalUpload } from "./media.local"

// A 1×1 PNG, a PDF header and an HTML page named like a photo.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n")
const HTML = Buffer.from("<html><script>alert(1)</script></html>")

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "rg-media-"))
  Object.assign(env, { MEDIA_DRIVER: "local", MEDIA_LOCAL_DIR: dir, CLOUDINARY_CLOUD_NAME: undefined, CLOUDINARY_API_KEY: undefined, CLOUDINARY_API_SECRET: undefined })
})
afterEach(async () => {
  Object.assign(env, { MEDIA_DRIVER: undefined, MEDIA_LOCAL_DIR: undefined })
  await rm(dir, { recursive: true, force: true })
})

const sign = (kind: Parameters<typeof signUpload>[0] = "INVOICE", owner = "grn1", user = "u7") => signUpload(kind, owner, user) as LocalSignedUpload
const fields = (s: LocalSignedUpload) => ({ timestamp: s.timestamp, signature: s.signature, folder: s.folder, publicId: s.publicId, allowedFormats: s.allowedFormats })

describe("local file storage: signing", () => {
  it("counts as configured without any Cloudinary keys, and points the browser at this server", () => {
    expect(isMediaConfigured()).toBe(true)
    const s = sign()
    expect(s.uploadUrl).toBe(LOCAL_UPLOAD_PATH)
    expect(s.folder).toBe("rg-assets/invoice/grn1/u7")
    expect(s.publicId).toMatch(/^[0-9a-f-]{36}$/)
    expect(s).not.toHaveProperty("cloudName")
  })
  it("is off unless asked for: with no driver and no keys, storage is not configured", () => {
    Object.assign(env, { MEDIA_DRIVER: undefined })
    expect(isMediaConfigured()).toBe(false)
  })
})

describe("local file storage: upload", () => {
  it("stores a photo under its kind/owner/uploader folder and gives back what the app records", async () => {
    const s = sign()
    const r = await storeLocalFile(dir, fields(s), { buffer: PNG, originalname: "invoice.PNG" }, "u7")
    expect(r).toEqual({ publicId: `${s.folder}/${s.publicId}`, bytes: PNG.length, format: "png" })
    expect((await stat(path.join(dir, s.folder, `${s.publicId}.png`))).size).toBe(PNG.length)
  })

  it("accepts a PDF invoice, because invoices may be PDF", async () => {
    const s = sign("INVOICE")
    expect((await storeLocalFile(dir, fields(s), { buffer: PDF, originalname: "bill.pdf" }, "u7")).format).toBe("pdf")
  })

  it("refuses a changed folder or id: the signature no longer fits", async () => {
    const s = sign()
    await expect(storeLocalFile(dir, { ...fields(s), folder: "rg-assets/invoice/grn2/u7" }, { buffer: PNG, originalname: "a.png" }, "u7")).rejects.toMatchObject({ statusCode: 400 })
    await expect(storeLocalFile(dir, { ...fields(s), publicId: "11111111-1111-1111-1111-111111111111" }, { buffer: PNG, originalname: "a.png" }, "u7")).rejects.toMatchObject({ statusCode: 400 })
  })

  it("refuses someone else's signature: the folder names the person who may upload", async () => {
    const s = sign("INVOICE", "grn1", "u7")
    await expect(storeLocalFile(dir, fields(s), { buffer: PNG, originalname: "a.png" }, "u9")).rejects.toMatchObject({ statusCode: 403 })
  })

  it("refuses a signature older than ten minutes", () => {
    const s = sign()
    const late = (s.timestamp + 11 * 60) * 1000
    expect(() => verifyLocalUpload(fields(s), "u7", late)).toThrow(expect.objectContaining({ statusCode: 400 }))
    expect(() => verifyLocalUpload(fields(s), "u7", (s.timestamp + 60) * 1000)).not.toThrow()
  })

  it("refuses a file type the kind doesn't allow, and a page dressed up as a photo", async () => {
    const photo = sign("PHOTO")
    await expect(storeLocalFile(dir, fields(photo), { buffer: PDF, originalname: "a.pdf" }, "u7")).rejects.toMatchObject({ statusCode: 400 })
    await expect(storeLocalFile(dir, fields(photo), { buffer: HTML, originalname: "a.png" }, "u7")).rejects.toMatchObject({ statusCode: 400 })
    await expect(storeLocalFile(dir, fields(photo), { buffer: PNG, originalname: "a.html" }, "u7")).rejects.toMatchObject({ statusCode: 400 })
  })

  it("never writes outside its folder, even with a signed-looking path", async () => {
    const s = sign("INVOICE", "..", "u7")
    await expect(storeLocalFile(dir, fields(s), { buffer: PNG, originalname: "a.png" }, "u7")).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe("local file storage: download", () => {
  it("gives a five-minute link that opens the stored file, with a fixed content type", async () => {
    const s = sign()
    const stored = await storeLocalFile(dir, fields(s), { buffer: PNG, originalname: "a.png" }, "u7")
    const { url, expiresAt } = signedDeliveryUrl(stored.publicId, "png")
    expect(url.startsWith(`${LOCAL_UPLOAD_PATH}/file?token=`)).toBe(true)
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now())
    const { publicId, format } = verifyLocalDelivery(new URL(url, "http://x").searchParams.get("token")!)
    const f = await openLocalFile(dir, publicId, format)
    expect(f.contentType).toBe("image/png")
    expect(await readFile(f.path)).toEqual(PNG)
  })

  it("refuses an expired or changed link", () => {
    const { url } = signedDeliveryUrl("rg-assets/invoice/grn1/u7/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "png")
    const token = new URL(url, "http://x").searchParams.get("token")!
    expect(() => verifyLocalDelivery(token, Date.now() + 6 * 60 * 1000)).toThrow(expect.objectContaining({ statusCode: 403 }))
    expect(() => verifyLocalDelivery(token.slice(0, -2) + "xx")).toThrow(expect.objectContaining({ statusCode: 403 }))
  })

  it("says 404 for a file that isn't there", async () => {
    await expect(openLocalFile(dir, "rg-assets/invoice/grn1/u7/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "png")).rejects.toMatchObject({ statusCode: 404 })
  })
})
