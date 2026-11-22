import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("./auth.service", () => ({
  login: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  changePassword: vi.fn(),
  getMe: vi.fn(),
}))
vi.mock("../../middleware/rateLimit", () => ({ loginLimiter: (_q: unknown, _s: unknown, n: () => void) => n() }))
vi.mock("../../core/permissions.service", () => ({
  getAccess: vi.fn(async () => ({ isActive: true, role: "IT_MANAGER", departmentId: "d1", permissions: new Set(["po.approve", "asset.manage"]) })),
}))

import app from "../../app"
import * as service from "./auth.service"
import { signAccessToken } from "./auth.utils"

const publicUser = { id: "u1", idCode: "RG-001", fullName: "Karim", email: "k@r.com", role: "IT_MANAGER", departmentId: "d1", departmentName: "IT", isActive: true, mustChangePassword: false }
const token = signAccessToken({ sub: "u1", role: "IT_MANAGER", departmentId: "d1", email: "k@r.com", mustChangePassword: false })

beforeEach(() => vi.clearAllMocks())

describe("POST /api/auth/login", () => {
  it("returns the access token + user and sets an HttpOnly, SameSite=Lax refresh cookie on /", async () => {
    vi.mocked(service.login).mockResolvedValue({ accessToken: "a", refreshToken: "r", user: publicUser } as never)
    const res = await request(app).post("/api/auth/login").send({ email: "k@r.com", password: "pw" })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ accessToken: "a", user: publicUser })
    const c = String(res.headers["set-cookie"]?.[0])
    expect(c).toMatch(/refreshToken=r/)
    expect(c).toMatch(/Path=\//)
    expect(c).toMatch(/HttpOnly/)
    expect(c).toMatch(/SameSite=Lax/)
  })
  it("400s a malformed body", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "not-an-email" })
    expect(res.status).toBe(400)
  })
})

describe("POST /api/auth/refresh", () => {
  it("401s without a cookie", async () => {
    expect((await request(app).post("/api/auth/refresh")).status).toBe(401)
  })
  it("rotates the cookie", async () => {
    vi.mocked(service.refresh).mockResolvedValue({ accessToken: "a2", refreshToken: "r2", user: publicUser } as never)
    const res = await request(app).post("/api/auth/refresh").set("Cookie", "refreshToken=r")
    expect(res.status).toBe(200)
    expect(String(res.headers["set-cookie"]?.[0])).toMatch(/refreshToken=r2/)
  })
})

describe("GET /api/auth/me", () => {
  it("returns the user and sorted effective permissions", async () => {
    vi.mocked(service.getMe).mockResolvedValue(publicUser as never)
    const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ user: publicUser, permissions: ["asset.manage", "po.approve"] })
  })
  it("401s without a token", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401)
  })
})

describe("POST /api/auth/forgot-password", () => {
  it("always answers 204", async () => {
    const res = await request(app).post("/api/auth/forgot-password").send({ email: "anyone@example.com" })
    expect(res.status).toBe(204)
  })
})
