import { beforeEach, describe, expect, it, vi } from "vitest"

const { user, userPermission, auditLog } = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  userPermission: { upsert: vi.fn(), deleteMany: vi.fn() },
  auditLog: { create: vi.fn() },
}))
vi.mock("../config/prisma", () => ({
  default: {
    user,
    userPermission,
    $transaction: async (fn: (tx: unknown) => unknown) => fn({ user, userPermission, auditLog }),
  },
}))

import { getAccess, holdersOf, invalidateAccess, setOverride } from "./permissions.service"

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  invalidateAccess("u1")
})

function row(over: Record<string, unknown> = {}) {
  return { id: "u1", role: "FINANCE", departmentId: "d1", isActive: true, permissionOverrides: [], ...over }
}

describe("getAccess", () => {
  it("returns role defaults plus overrides", async () => {
    user.findUnique.mockResolvedValue(row({ permissionOverrides: [{ key: "price.view", granted: true }] }))
    const a = await getAccess("u1")
    expect(a.permissions.has("price.view")).toBe(true)
    expect(a.isActive).toBe(true)
  })
  it("caches for 30 s and re-reads after invalidateAccess", async () => {
    user.findUnique.mockResolvedValue(row())
    await getAccess("u1")
    await getAccess("u1")
    expect(user.findUnique).toHaveBeenCalledTimes(1)
    invalidateAccess("u1")
    await getAccess("u1")
    expect(user.findUnique).toHaveBeenCalledTimes(2)
  })
  it("re-reads once 30 s have passed (a deactivation bites within 30 s)", async () => {
    vi.useFakeTimers()
    user.findUnique.mockResolvedValueOnce(row()).mockResolvedValueOnce(row({ isActive: false }))
    expect((await getAccess("u1")).isActive).toBe(true)
    vi.advanceTimersByTime(30_001)
    expect((await getAccess("u1")).isActive).toBe(false)
  })
  it("treats a missing user as inactive with no permissions", async () => {
    user.findUnique.mockResolvedValue(null)
    const a = await getAccess("u1")
    expect(a.isActive).toBe(false)
    expect(a.permissions.size).toBe(0)
  })
})

describe("setOverride", () => {
  it("refuses to give an Employee price.view (400)", async () => {
    user.findUnique.mockResolvedValue(row({ role: "EMPLOYEE" }))
    await expect(setOverride("u1", "price.view", true, "admin")).rejects.toMatchObject({ statusCode: 400 })
    expect(userPermission.upsert).not.toHaveBeenCalled()
  })
  it("allows removing price.view from an Employee (it's a no-op, but harmless)", async () => {
    user.findUnique.mockResolvedValue(row({ role: "EMPLOYEE" }))
    await setOverride("u1", "price.view", false, "admin")
    expect(userPermission.upsert).toHaveBeenCalled()
  })
  it("grants, audits GRANT and invalidates the cache", async () => {
    user.findUnique.mockResolvedValue(row())
    await getAccess("u1")
    await setOverride("u1", "price.view", true, "admin")
    expect(auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "GRANT", entity: "USER_PERMISSION" }) }))
    await getAccess("u1")
    expect(user.findUnique).toHaveBeenCalledTimes(3) // getAccess, setOverride lookup, getAccess after invalidation
  })
  it("clears with granted=null and audits CLEAR", async () => {
    user.findUnique.mockResolvedValue(row())
    await setOverride("u1", "price.view", null, "admin")
    expect(userPermission.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", key: "price.view" } })
    expect(auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: "CLEAR" }) }))
  })
  it("404s for an unknown user", async () => {
    user.findUnique.mockResolvedValue(null)
    await expect(setOverride("nope", "price.view", true, "admin")).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe("holdersOf", () => {
  it("returns active users whose effective set has the key, honouring department and exclusions", async () => {
    user.findMany.mockResolvedValue([
      row({ id: "a", role: "IT_MANAGER" }),
      row({ id: "b", role: "IT_MANAGER", permissionOverrides: [{ key: "po.approve", granted: false }] }),
      row({ id: "c", role: "EMPLOYEE", permissionOverrides: [{ key: "po.approve", granted: true }] }),
    ])
    expect(await holdersOf("po.approve")).toEqual(["a", "c"])
    expect(await holdersOf("po.approve", { excludeUserId: "a" })).toEqual(["c"])
    expect(user.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { isActive: true } }))
    await holdersOf("po.approve", { departmentId: "d9" })
    expect(user.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { isActive: true, departmentId: "d9" } }))
  })
})
