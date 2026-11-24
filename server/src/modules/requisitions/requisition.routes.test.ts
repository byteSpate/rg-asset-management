import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("./requisition.service", () => ({
  createDraft: vi.fn(async () => ({ id: "r1" })),
  updateDraft: vi.fn(),
  submit: vi.fn(),
  deptDecide: vi.fn(),
  itDecide: vi.fn(),
  cancel: vi.fn(),
  getRequisition: vi.fn(),
  listRequisitions: vi.fn(async () => []),
  trackingBoard: vi.fn(async () => []),
  availableAssets: vi.fn(async () => []),
  letterSource: vi.fn(async () => ({ refNo: "REQ-2026-0001" })),
}))
vi.mock("./requisition.letter", () => ({ renderRequisitionLetter: vi.fn(() => "<p>letter</p>") }))
vi.mock("../../core/pdf", async (orig) => ({ ...(await orig<typeof import("../../core/pdf")>()), renderPdf: vi.fn(async () => Buffer.from("%PDF-1.4")) }))
vi.mock("../../core/permissions.service", () => ({
  getAccess: vi.fn(async (id: string) => ({
    isActive: true, role: "EMPLOYEE", departmentId: "d",
    permissions: new Set(id === "mgmt" ? ["requisition.view_all"] : ["requisition.create", "requisition.view_own"]),
  })),
  holdersOf: vi.fn(async () => []),
}))

import app from "../../app"
import { signAccessToken } from "../auth/auth.utils"
import * as service from "./requisition.service"

const tok = (sub: string) => `Bearer ${signAccessToken({ sub, role: "EMPLOYEE", departmentId: "d", email: "x@r.com", mustChangePassword: false })}`
const body = { categoryId: "c1", quantity: 1, specification: "14 inch laptop", purpose: "New joiner", urgency: "NORMAL" }

beforeEach(() => vi.clearAllMocks())

describe("requisition routes", () => {
  it.each([
    ["quantity 0", { quantity: 0 }, "quantity"],
    ["quantity 51", { quantity: 51 }, "quantity"],
    ["a blank specification", { specification: "   " }, "specification"],
    ["a needed-by date in the past", { neededBy: "2020-01-01" }, "neededBy"],
  ])("POST refuses %s with 400 naming the field (Review Focus 5)", async (_, over, field) => {
    const res = await request(app).post("/api/requisitions").set("Authorization", tok("emp")).send({ ...body, ...over })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(new RegExp(`^${field}`))
    expect(service.createDraft).not.toHaveBeenCalled()
  })

  it("POST creates a draft for the caller", async () => {
    const res = await request(app).post("/api/requisitions").set("Authorization", tok("emp")).send(body)
    expect(res.status).toBe(201)
    expect(service.createDraft).toHaveBeenCalledWith("emp", expect.objectContaining({ quantity: 1 }))
  })

  it("tracking needs requisition.view_all", async () => {
    expect((await request(app).get("/api/requisitions/tracking").set("Authorization", tok("emp"))).status).toBe(403)
    expect((await request(app).get("/api/requisitions/tracking").set("Authorization", tok("mgmt"))).status).toBe(200)
  })

  it("the letter downloads as a PDF named after the reference", async () => {
    const res = await request(app).get("/api/requisitions/r1/letter.pdf").set("Authorization", tok("emp"))
    expect(res.status).toBe(200)
    expect(res.headers["content-type"]).toMatch(/application\/pdf/)
    expect(res.headers["content-disposition"]).toContain("REQ-2026-0001.pdf")
  })

  it("an impossible needed-by date is a 400 on neededBy, not a 500 (review Important 3)", async () => {
    const res = await request(app).post("/api/requisitions").set("Authorization", tok("emp")).send({ ...body, neededBy: "2099-02-30" })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/^neededBy/)
  })

  it("a partial draft patch does not reset urgency (review Important 2)", async () => {
    const { draftPatchSchema } = await import("./requisition.validators")
    expect(draftPatchSchema.parse({ specification: "new text" })).toEqual({ specification: "new text" })
  })

  it("submit needs requisition.create (review: revoked permission)", async () => {
    expect((await request(app).post("/api/requisitions/r1/submit").set("Authorization", tok("mgmt"))).status).toBe(403)
  })

  it("department decision needs approve as a boolean", async () => {
    const res = await request(app).post("/api/requisitions/r1/dept-decision").set("Authorization", tok("emp")).send({ approve: "yes" })
    expect(res.status).toBe(400)
  })
})
