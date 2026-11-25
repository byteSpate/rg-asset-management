import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("./users.service", () => ({
  registerDeactivationHook: vi.fn(),
  listUsers: vi.fn(async () => []),
  createUser: vi.fn(async () => ({ id: "n1" })),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  deactivateUser: vi.fn(),
  reactivateUser: vi.fn(),
  resendInvite: vi.fn(),
}))
vi.mock("./users.import", () => ({ previewUserImport: vi.fn(), commitUserImport: vi.fn(), sendPendingInvites: vi.fn(async () => ({ sent: 0, remaining: 0 })), USER_IMPORT_COLUMNS: [], userImportSamples: () => [] }))
vi.mock("../../core/permissions.service", () => ({
  getAccess: vi.fn(async (id: string) => ({ isActive: true, role: "SYS_ADMIN", departmentId: "d", permissions: new Set(id === "admin" ? ["user.manage"] : []) })),
  setOverride: vi.fn(),
}))

import app from "../../app"
import * as perms from "../../core/permissions.service"
import { signAccessToken } from "../auth/auth.utils"
import * as service from "./users.service"

const tok = (sub: string) => `Bearer ${signAccessToken({ sub, role: "SYS_ADMIN", departmentId: "d", email: "x@r.com", mustChangePassword: false })}`

beforeEach(() => vi.clearAllMocks())

describe("users routes", () => {
  it("non-admin calling GET /api/users → 403", async () => {
    expect((await request(app).get("/api/users").set("Authorization", tok("emp"))).status).toBe(403)
  })
  it("POST /api/users validates the body (400 on a bad role)", async () => {
    const res = await request(app).post("/api/users").set("Authorization", tok("admin")).send({ fullName: "A", email: "a@r.com", role: "BOSS", departmentId: "d" })
    expect(res.status).toBe(400)
    expect(service.createUser).not.toHaveBeenCalled()
  })
  it("POST /api/users creates as the caller", async () => {
    const res = await request(app).post("/api/users").set("Authorization", tok("admin")).send({ fullName: "A", email: "a@r.com", role: "EMPLOYEE", departmentId: "d" })
    expect(res.status).toBe(201)
    expect(service.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: "a@r.com" }), "admin")
  })
  it("PUT /api/users/:id/permissions/:key passes granted through", async () => {
    const res = await request(app).put("/api/users/u1/permissions/price.view").set("Authorization", tok("admin")).send({ granted: true })
    expect(res.status).toBe(204)
    expect(perms.setOverride).toHaveBeenCalledWith("u1", "price.view", true, "admin")
  })
  it("PUT permissions with an unknown key → 404", async () => {
    const res = await request(app).put("/api/users/u1/permissions/nope").set("Authorization", tok("admin")).send({ granted: true })
    expect(res.status).toBe(404)
  })
  it("POST /:id/deactivate calls the service", async () => {
    expect((await request(app).post("/api/users/u1/deactivate").set("Authorization", tok("admin"))).status).toBe(204)
    expect(service.deactivateUser).toHaveBeenCalledWith("u1", "admin")
  })
  it("rejects a 3 MB import file with 413 before parsing", async () => {
    const res = await request(app)
      .post("/api/users/import/preview")
      .set("Authorization", tok("admin"))
      .attach("file", Buffer.alloc(3 * 1024 * 1024, 1), "big.xlsx")
    expect(res.status).toBe(413)
  })
})
