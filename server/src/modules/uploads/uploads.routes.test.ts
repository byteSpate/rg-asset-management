import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import request from "supertest"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../core/permissions.service", () => ({
  getAccess: vi.fn(async () => ({ isActive: true, role: "STORE", departmentId: "d", permissions: new Set(["receiving.manage", "settings.manage"]) })),
}))
vi.mock("../../core/pdf", () => ({ renderPdf: vi.fn(async () => Buffer.from("%PDF-1.4")), renderLetterhead: vi.fn(() => "<html/>") }))

import app from "../../app"
import { env } from "../../config/env"
import { signAccessToken } from "../auth/auth.utils"

const auth = `Bearer ${signAccessToken({ sub: "u", role: "STORE", departmentId: "d", email: "s@r.com", mustChangePassword: false })}`

// A developer's local .env may say MEDIA_DRIVER=local; these tests say it themselves.
beforeEach(() => Object.assign(env, { MEDIA_DRIVER: undefined }))

describe("POST /api/uploads/sign", () => {
  it("signs an upload for a signed-in user", async () => {
    Object.assign(env, { CLOUDINARY_CLOUD_NAME: "rg", CLOUDINARY_API_KEY: "k", CLOUDINARY_API_SECRET: "s" })
    const res = await request(app).post("/api/uploads/sign").set("Authorization", auth).send({ kind: "INVOICE", ownerId: "grn1" })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ folder: "rg-assets/invoice/grn1/u", resourceType: "image" })
  })
  it("400s an unknown kind", async () => {
    const res = await request(app).post("/api/uploads/sign").set("Authorization", auth).send({ kind: "VIRUS", ownerId: "x" })
    expect(res.status).toBe(400)
  })
  it("401s without sign-in", async () => {
    expect((await request(app).post("/api/uploads/sign").send({ kind: "PHOTO", ownerId: "x" })).status).toBe(401)
  })
})

describe("GET /api/health/pdf", () => {
  it("returns a PDF for settings.manage holders", async () => {
    const res = await request(app).get("/api/health/pdf").set("Authorization", auth)
    expect(res.status).toBe(200)
    expect(res.headers["content-type"]).toBe("application/pdf")
  })
  it("requires sign-in", async () => {
    expect((await request(app).get("/api/health/pdf")).status).toBe(401)
  })
})

describe("local file storage routes (MEDIA_DRIVER=local)", () => {
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "rg-route-media-"))
    // The real default folder starts with a dot (.local-media), which Express's sendFile refuses to serve unless told it may.
    Object.assign(env, { MEDIA_DRIVER: "local", MEDIA_LOCAL_DIR: path.join(dir, ".local-media") })
  })
  afterEach(async () => {
    Object.assign(env, { MEDIA_DRIVER: undefined, MEDIA_LOCAL_DIR: undefined })
    await rm(dir, { recursive: true, force: true })
  })

  async function signed() {
    return (await request(app).post("/api/uploads/sign").set("Authorization", auth).send({ kind: "INVOICE", ownerId: "grn1" })).body as { uploadUrl: string; timestamp: number; signature: string; folder: string; publicId: string; allowedFormats: string }
  }
  const post = (s: Awaited<ReturnType<typeof signed>>, file: Buffer, name: string, folder = s.folder) =>
    request(app).post("/api/uploads/local").set("Authorization", auth)
      .field("timestamp", String(s.timestamp)).field("signature", s.signature).field("folder", folder).field("public_id", s.publicId).field("allowed_formats", s.allowedFormats)
      .attach("file", file, name)

  it("signs for this server, takes the file, and opens it again through a short link", async () => {
    const s = await signed()
    expect(s.uploadUrl).toBe("/api/uploads/local")
    const up = await post(s, PNG, "invoice.png")
    expect(up.status).toBe(201)
    expect(up.body).toMatchObject({ public_id: `${s.folder}/${s.publicId}`, bytes: PNG.length, format: "png" })

    const { signedDeliveryUrl } = await import("../../core/media")
    const link = signedDeliveryUrl(up.body.public_id, up.body.format).url
    const got = await request(app).get(link).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on("data", (d: Buffer) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))) })
    expect(got.status).toBe(200)
    expect(got.headers["content-type"]).toBe("image/png")
    expect(got.headers["x-content-type-options"]).toBe("nosniff")
    expect(got.body).toEqual(PNG)
  })

  it("needs a sign-in to upload, but the file link carries its own permission", async () => {
    const s = await signed()
    expect((await request(app).post("/api/uploads/local").attach("file", PNG, "a.png")).status).toBe(401)
    expect((await request(app).get("/api/uploads/local/file?token=nope")).status).toBe(403)
    expect(s.folder).toContain("grn1")
  })

  it("refuses a page posing as a photo, and a folder that isn't the one signed", async () => {
    const s = await signed()
    expect((await post(s, Buffer.from("<html></html>"), "a.png")).status).toBe(400)
    expect((await post(s, PNG, "a.png", "rg-assets/invoice/grn2/u")).status).toBe(400)
  })

  it("does not exist unless local storage is on", async () => {
    Object.assign(env, { MEDIA_DRIVER: undefined })
    expect((await request(app).post("/api/uploads/local").set("Authorization", auth).attach("file", PNG, "a.png")).status).toBe(404)
    expect((await request(app).get("/api/uploads/local/file?token=x")).status).toBe(404)
  })
})
