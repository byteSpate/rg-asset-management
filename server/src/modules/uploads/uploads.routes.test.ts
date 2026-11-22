import request from "supertest"
import { describe, expect, it, vi } from "vitest"

vi.mock("../../core/permissions.service", () => ({
  getAccess: vi.fn(async () => ({ isActive: true, role: "STORE", departmentId: "d", permissions: new Set(["receiving.manage", "settings.manage"]) })),
}))
vi.mock("../../core/pdf", () => ({ renderPdf: vi.fn(async () => Buffer.from("%PDF-1.4")), renderLetterhead: vi.fn(() => "<html/>") }))

import app from "../../app"
import { env } from "../../config/env"
import { signAccessToken } from "../auth/auth.utils"

const auth = `Bearer ${signAccessToken({ sub: "u", role: "STORE", departmentId: "d", email: "s@r.com", mustChangePassword: false })}`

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
