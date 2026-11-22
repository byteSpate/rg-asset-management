import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../core/settings.service", () => ({
  getAllSettings: vi.fn(async () => ({ "tracking.stuckDays": 3 })),
  setSetting: vi.fn(async () => {}),
}))

vi.mock("../../core/permissions.service", () => ({
  getAccess: vi.fn(async (id: string) => ({
    isActive: true,
    role: id === "admin1" ? "SYS_ADMIN" : "EMPLOYEE",
    departmentId: "d1",
    permissions: new Set(id === "admin1" ? ["settings.manage"] : ["requisition.create"]),
  })),
}))

import app from "../../app"
import * as service from "../../core/settings.service"
import { signAccessToken } from "../auth/auth.utils"

const token = signAccessToken({ sub: "admin1", role: "SYS_ADMIN", departmentId: "d1", email: "a@r.test", mustChangePassword: false })
const auth = { Authorization: `Bearer ${token}` }

beforeEach(() => vi.clearAllMocks())

describe("settings routes", () => {
  it("GET /api/settings returns all settings", async () => {
    const res = await request(app).get("/api/settings").set(auth)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ settings: { "tracking.stuckDays": 3 } })
  })
  it("PUT a valid value saves it as the caller", async () => {
    const res = await request(app).put("/api/settings/tracking.stuckDays").set(auth).send({ value: 4 })
    expect(res.status).toBe(204)
    expect(service.setSetting).toHaveBeenCalledWith("tracking.stuckDays", 4, "admin1")
  })
  it("PUT an invalid value is 400 and saves nothing", async () => {
    const res = await request(app).put("/api/settings/tracking.stuckDays").set(auth).send({ value: 0 })
    expect(res.status).toBe(400)
    expect(service.setSetting).not.toHaveBeenCalled()
  })
  it("PUT an unknown key is 404", async () => {
    const res = await request(app).put("/api/settings/nope").set(auth).send({ value: 1 })
    expect(res.status).toBe(404)
  })
  it("refuses a user without settings.manage (403)", async () => {
    const emp = signAccessToken({ sub: "emp1", role: "EMPLOYEE", departmentId: "d1", email: "e@r.test", mustChangePassword: false })
    const res = await request(app).put("/api/settings/tracking.stuckDays").set({ Authorization: `Bearer ${emp}` }).send({ value: 4 })
    expect(res.status).toBe(403)
    expect(service.setSetting).not.toHaveBeenCalled()
  })
  it("requires sign-in", async () => {
    expect((await request(app).get("/api/settings")).status).toBe(401)
  })
})
