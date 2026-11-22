import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({ status: "LOGGED", dispatchId: "d" })) }))
vi.mock("../../core/mailer", () => ({ sendMail }))

import prisma from "../../config/prisma"
import { setOverride } from "../../core/permissions.service"

import { resetDb } from "../../test/db"
import { makeDepartment, makeUser } from "../../test/factories"
import { createUser, deactivateUser, deactivationBlockers, registerDeactivationHook, updateUser, __resetHooksForTests } from "./users.service"

beforeEach(async () => {
  await resetDb()
  vi.clearAllMocks()
  __resetHooksForTests()
})
afterAll(() => prisma.$disconnect())

async function admin() {
  return makeUser({ role: "SYS_ADMIN", email: "admin@rising.test" })
}

describe("createUser", () => {
  it("generates RG-U-0001 when idCode is blank, and invites by email", async () => {
    const a = await admin()
    const it_ = await makeDepartment()
    const u = await createUser({ fullName: "Karim", email: " Karim@Rising.com ", role: "IT_MANAGER", departmentId: it_.id }, a.id)
    expect(u.idCode).toBe("RG-U-0001")
    expect(u.email).toBe("karim@rising.com")
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "karim@rising.com", kind: "CREDENTIALS" }))
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } })
    expect(row.mustChangePassword).toBe(true)
    expect(row.inviteSentAt).not.toBeNull()
  })
  it("stores idCode trimmed and upper-cased", async () => {
    const a = await admin()
    const d = await makeDepartment()
    const u = await createUser({ fullName: "Rahim", email: "rahim@rising.com", idCode: " rg-001 ", role: "EMPLOYEE", departmentId: d.id }, a.id)
    expect(u.idCode).toBe("RG-001")
  })
  it("rejects an idCode that differs only by case (409, field idCode)", async () => {
    const a = await admin()
    const d = await makeDepartment()
    await createUser({ fullName: "A", email: "a@rising.com", idCode: "RG-001", role: "EMPLOYEE", departmentId: d.id }, a.id)
    await expect(
      createUser({ fullName: "B", email: "b@rising.com", idCode: "rg-001", role: "EMPLOYEE", departmentId: d.id }, a.id)
    ).rejects.toMatchObject({ statusCode: 409, details: { field: "idCode" } })
  })
  it("rejects a duplicate email (409, field email)", async () => {
    const a = await admin()
    const d = await makeDepartment()
    await createUser({ fullName: "A", email: "a@rising.com", role: "EMPLOYEE", departmentId: d.id }, a.id)
    await expect(
      createUser({ fullName: "B", email: "A@rising.com", role: "EMPLOYEE", departmentId: d.id }, a.id)
    ).rejects.toMatchObject({ statusCode: 409, details: { field: "email" } })
  })
})

describe("updateUser", () => {
  it("changing a FINANCE user with a price.view grant to EMPLOYEE removes the grant", async () => {
    const a = await admin()
    const f = await makeUser({ role: "FINANCE" })
    await setOverride(f.id, "price.view", true, a.id)
    await updateUser(f.id, { role: "EMPLOYEE" }, a.id)
    expect(await prisma.userPermission.count({ where: { userId: f.id, key: "price.view" } })).toBe(0)
  })
})

describe("deactivation guard", () => {
  it("blocks deactivating the only IT Manager", async () => {
    const a = await admin()
    const itm = await makeUser({ role: "IT_MANAGER" })
    await expect(deactivateUser(itm.id, a.id)).rejects.toMatchObject({
      statusCode: 409,
      details: { blockers: expect.arrayContaining([expect.objectContaining({ key: "requisition.it_decide" })]) },
    })
  })
  it("allows it when a second IT Manager exists", async () => {
    const a = await admin()
    const itm = await makeUser({ role: "IT_MANAGER" })
    await makeUser({ role: "IT_MANAGER" })
    const blockers = await deactivationBlockers(itm.id)
    expect(blockers.map((b) => b.key)).not.toContain("requisition.it_decide")
    void a
  })
  it("blocks deactivating the last reviewer of a department with no HR fallback", async () => {
    const sales = await makeDepartment("SALES", "Sales")
    const rev = await makeUser({ role: "DEPT_REVIEWER", departmentId: sales.id })
    const blockers = await deactivationBlockers(rev.id)
    expect(blockers).toContainEqual({ key: "requisition.dept_review", departmentId: sales.id })
  })
  it("allows it when another active user holds requisition.dept_review_any", async () => {
    const a = await admin()
    const sales = await makeDepartment("SALES", "Sales")
    const rev = await makeUser({ role: "DEPT_REVIEWER", departmentId: sales.id })
    const hr = await makeUser({ role: "DEPT_REVIEWER" })
    await setOverride(hr.id, "requisition.dept_review_any", true, a.id)
    const blockers = await deactivationBlockers(rev.id)
    expect(blockers.find((b) => b.key === "requisition.dept_review")).toBeUndefined()
  })
  it("refuses to deactivate yourself", async () => {
    const a = await admin()
    await expect(deactivateUser(a.id, a.id)).rejects.toMatchObject({ statusCode: 400 })
  })
  it("runs registered hooks inside the transaction, revokes tokens and sets isActive=false", async () => {
    const a = await admin()
    const e = await makeUser()
    await prisma.refreshToken.create({ data: { userId: e.id, tokenHash: "h", expiresAt: new Date(Date.now() + 60_000) } })
    const hook = vi.fn(async (tx: { user: { findUnique: (a: unknown) => Promise<unknown> } }) => {
      await tx.user.findUnique({ where: { id: e.id } })
    })
    registerDeactivationHook(hook as never)
    await deactivateUser(e.id, a.id)
    expect(hook).toHaveBeenCalledWith(expect.anything(), e.id, a.id)
    const row = await prisma.user.findUniqueOrThrow({ where: { id: e.id } })
    expect(row.isActive).toBe(false)
    expect(row.deactivatedBy).toBe(a.id)
    expect((await prisma.refreshToken.findFirstOrThrow({ where: { userId: e.id } })).revokedAt).not.toBeNull()
  })
  it("rolls everything back when a hook throws", async () => {
    const a = await admin()
    const e = await makeUser()
    registerDeactivationHook(async () => {
      throw new Error("boom")
    })
    await expect(deactivateUser(e.id, a.id)).rejects.toThrow("boom")
    expect((await prisma.user.findUniqueOrThrow({ where: { id: e.id } })).isActive).toBe(true)
  })
})

describe("stage coverage guard on role and permission changes (review #1)", () => {
  it("refuses to change the only IT Manager to Employee", async () => {
    const a = await admin()
    const itm = await makeUser({ role: "IT_MANAGER" })
    await expect(updateUser(itm.id, { role: "EMPLOYEE" }, a.id)).rejects.toMatchObject({
      statusCode: 409,
      details: { blockers: expect.arrayContaining([expect.objectContaining({ key: "requisition.it_decide" })]) },
    })
    expect((await prisma.user.findUniqueOrThrow({ where: { id: itm.id } })).role).toBe("IT_MANAGER")
  })
  it("refuses to remove po.approve from its only holder", async () => {
    const a = await admin()
    const itm = await makeUser({ role: "IT_MANAGER" })
    await expect(setOverride(itm.id, "po.approve", false, a.id)).rejects.toMatchObject({ statusCode: 409 })
  })
  it("refuses to demote the only System Administrator (no one could manage users)", async () => {
    const a = await admin()
    await expect(updateUser(a.id, { role: "EMPLOYEE" }, a.id)).rejects.toMatchObject({
      statusCode: 409,
      details: { blockers: expect.arrayContaining([expect.objectContaining({ key: "user.manage" })]) },
    })
  })
  it("refuses to move the last reviewer out of their department when there's no HR fallback", async () => {
    const a = await admin()
    const sales = await makeDepartment("SALES", "Sales")
    const it_ = await makeDepartment()
    const rev = await makeUser({ role: "DEPT_REVIEWER", departmentId: sales.id })
    await expect(updateUser(rev.id, { departmentId: it_.id }, a.id)).rejects.toMatchObject({ statusCode: 409 })
  })
  it("allows the change once someone else holds the key", async () => {
    const a = await admin()
    const itm = await makeUser({ role: "IT_MANAGER" })
    await makeUser({ role: "IT_MANAGER" })
    await updateUser(itm.id, { role: "EMPLOYEE" }, a.id)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: itm.id } })).role).toBe("EMPLOYEE")
  })
})

describe("generated ID Codes skip codes typed by hand (review #3)", () => {
  it("issues RG-U-0002 when RG-U-0001 was typed by an admin", async () => {
    const a = await admin()
    const d = await makeDepartment()
    await createUser({ fullName: "Typed", email: "typed@r.com", idCode: "RG-U-0001", role: "EMPLOYEE", departmentId: d.id }, a.id)
    const u = await createUser({ fullName: "Auto", email: "auto@r.com", role: "EMPLOYEE", departmentId: d.id }, a.id)
    expect(u.idCode).toBe("RG-U-0002")
  })
})
