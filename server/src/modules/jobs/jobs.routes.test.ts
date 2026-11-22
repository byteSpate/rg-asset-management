import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { setSetting } = vi.hoisted(() => ({ setSetting: vi.fn(async () => {}) }))
vi.mock("../../core/settings.service", () => ({ setSetting, getAllSettings: vi.fn(), getSetting: vi.fn() }))

import app from "../../app"
import { env } from "../../config/env"

beforeEach(() => {
  vi.clearAllMocks()
  env.CRON_SECRET = "cron-secret"
})

describe("GET /api/jobs/:name", () => {
  it("401 without a bearer", async () => {
    expect((await request(app).get("/api/jobs/heartbeat")).status).toBe(401)
  })
  it("401 with the wrong bearer", async () => {
    expect((await request(app).get("/api/jobs/heartbeat").set("Authorization", "Bearer nope")).status).toBe(401)
  })
  it("401 when CRON_SECRET isn't configured, even with an empty bearer", async () => {
    env.CRON_SECRET = undefined
    expect((await request(app).get("/api/jobs/heartbeat").set("Authorization", "Bearer ")).status).toBe(401)
  })
  it("404 for an unknown job", async () => {
    expect((await request(app).get("/api/jobs/nope").set("Authorization", "Bearer cron-secret")).status).toBe(404)
  })
  it("heartbeat writes jobs.lastHeartbeat and reports its summary", async () => {
    const res = await request(app).get("/api/jobs/heartbeat").set("Authorization", "Bearer cron-secret")
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ name: "heartbeat", summary: expect.any(String) })
    expect(setSetting).toHaveBeenCalledWith("jobs.lastHeartbeat", expect.any(String), "cron")
  })
})
