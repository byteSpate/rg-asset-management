import express from "express"
import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../core/permissions.service", () => ({ getAccess: vi.fn() }))

import { getAccess } from "../core/permissions.service"
import { errorHandler } from "./errorHandler"
import { requirePermission } from "./requirePermission"

function app(user?: { sub: string }) {
  const a = express()
  a.use((req, _res, next) => {
    if (user) req.user = { ...user, role: "EMPLOYEE", departmentId: "d", email: "e", mustChangePassword: false }
    next()
  })
  a.get("/x", requirePermission("user.manage", "settings.manage"), (req, res) => res.json({ ok: true, perms: [...req.access!.permissions] }))
  a.get("/active", requirePermission(), (_req, res) => res.json({ ok: true }))
  a.use(errorHandler)
  return a
}

const access = (over: object = {}) => ({ isActive: true, role: "SYS_ADMIN", departmentId: "d", permissions: new Set(["settings.manage"]), ...over })

beforeEach(() => vi.clearAllMocks())

describe("requirePermission", () => {
  it("401 without a signed-in user", async () => {
    expect((await request(app()).get("/x")).status).toBe(401)
  })
  it("401 'Account deactivated' for an inactive user", async () => {
    vi.mocked(getAccess).mockResolvedValue(access({ isActive: false }) as never)
    const res = await request(app({ sub: "u" })).get("/x")
    expect(res.status).toBe(401)
    expect(res.body.error).toBe("Account deactivated")
  })
  it("403 when none of the keys match", async () => {
    vi.mocked(getAccess).mockResolvedValue(access({ permissions: new Set(["report.view"]) }) as never)
    const res = await request(app({ sub: "u" })).get("/x")
    expect(res.status).toBe(403)
    expect(res.body.error).toBe("You don't have access to this")
  })
  it("passes when any key matches and exposes req.access", async () => {
    vi.mocked(getAccess).mockResolvedValue(access() as never)
    const res = await request(app({ sub: "u" })).get("/x")
    expect(res.status).toBe(200)
    expect(res.body.perms).toEqual(["settings.manage"])
  })
  it("with no keys only checks that the account is active", async () => {
    vi.mocked(getAccess).mockResolvedValue(access({ permissions: new Set() }) as never)
    expect((await request(app({ sub: "u" })).get("/active")).status).toBe(200)
  })
  it("carries its keys on the handler for the API docs", () => {
    expect(requirePermission("po.approve").permissions).toEqual(["po.approve"])
  })
})
