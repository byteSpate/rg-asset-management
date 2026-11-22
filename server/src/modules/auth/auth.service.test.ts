import { beforeEach, describe, expect, it, vi } from "vitest"

const { db, sendMail } = vi.hoisted(() => {
  const db = {
    user: { findUnique: vi.fn(), update: vi.fn() },
    refreshToken: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    passwordResetToken: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  }
  return { db, sendMail: vi.fn(async () => ({ status: "LOGGED", dispatchId: "d" })) }
})
vi.mock("../../config/prisma", () => ({ default: db }))
vi.mock("../../core/mailer", () => ({ sendMail }))

import { hashPassword, hashToken, verifyAccessToken } from "./auth.utils"
import { changePassword, login, refresh, requestPasswordReset, resetPassword } from "./auth.service"

let passwordHash: string
beforeEach(async () => {
  vi.clearAllMocks()
  passwordHash ??= await hashPassword("right-password")
})

function user(over: Record<string, unknown> = {}) {
  return {
    id: "u1", idCode: "RG-001", fullName: "Karim", email: "karim@rising.com", passwordHash, role: "IT_MANAGER",
    departmentId: "d1", department: { name: "IT" }, isActive: true, mustChangePassword: false, ...over,
  }
}

describe("login", () => {
  it("normalises the email before lookup", async () => {
    db.user.findUnique.mockResolvedValue(user())
    await login(" Karim@Rising.com ", "right-password")
    expect(db.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { email: "karim@rising.com" } }))
  })
  it("returns tokens whose payload carries role and department", async () => {
    db.user.findUnique.mockResolvedValue(user())
    const s = await login("karim@rising.com", "right-password")
    expect(verifyAccessToken(s.accessToken)).toMatchObject({ sub: "u1", role: "IT_MANAGER", departmentId: "d1" })
    expect(s.user).toMatchObject({ id: "u1", idCode: "RG-001", departmentName: "IT" })
    expect(db.refreshToken.create).toHaveBeenCalled()
  })
  it("records lastLoginAt on success", async () => {
    db.user.findUnique.mockResolvedValue(user())
    await login("karim@rising.com", "right-password")
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { lastLoginAt: expect.any(Date) } })
  })
  it("refuses a wrong password", async () => {
    db.user.findUnique.mockResolvedValue(user())
    await expect(login("karim@rising.com", "nope")).rejects.toMatchObject({ statusCode: 401, message: "Email or password is incorrect" })
  })
  it("refuses a deactivated user with the same message as a wrong password", async () => {
    db.user.findUnique.mockResolvedValue(user({ isActive: false }))
    await expect(login("karim@rising.com", "right-password")).rejects.toMatchObject({ statusCode: 401, message: "Email or password is incorrect" })
  })
  it("refuses an unknown email with the same message", async () => {
    db.user.findUnique.mockResolvedValue(null)
    await expect(login("x@y.z", "right-password")).rejects.toMatchObject({ statusCode: 401, message: "Email or password is incorrect" })
  })
})

describe("refresh", () => {
  const stored = (over = {}) => ({
    id: "rt1", tokenHash: hashToken("raw"), revokedAt: null, expiresAt: new Date(Date.now() + 60_000),
    sessionId: "s1", startedAt: new Date(), userAgent: "ua", user: user(), ...over,
  })
  it("rotates: revokes the old token and issues one in the same session", async () => {
    db.refreshToken.findUnique.mockResolvedValue(stored())
    const s = await refresh("raw")
    expect(db.refreshToken.update).toHaveBeenCalledWith({ where: { id: "rt1" }, data: { revokedAt: expect.any(Date) } })
    expect(db.refreshToken.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ sessionId: "s1" }) }))
    expect(s.refreshToken).not.toBe("raw")
  })
  it("refuses a revoked token", async () => {
    db.refreshToken.findUnique.mockResolvedValue(stored({ revokedAt: new Date() }))
    await expect(refresh("raw")).rejects.toMatchObject({ statusCode: 401 })
  })
  it("refuses when the account was deactivated", async () => {
    db.refreshToken.findUnique.mockResolvedValue(stored({ user: user({ isActive: false }) }))
    await expect(refresh("raw")).rejects.toMatchObject({ statusCode: 401 })
  })
})

describe("password reset", () => {
  it("silently does nothing for an unknown email", async () => {
    db.user.findUnique.mockResolvedValue(null)
    await requestPasswordReset("nobody@x.y")
    expect(sendMail).not.toHaveBeenCalled()
  })
  it("creates a token and emails a reset link to a known user", async () => {
    db.user.findUnique.mockResolvedValue(user())
    db.passwordResetToken.findFirst.mockResolvedValue(null)
    await requestPasswordReset(" KARIM@rising.com")
    expect(db.passwordResetToken.create).toHaveBeenCalled()
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "karim@rising.com", kind: "PASSWORD_RESET", text: expect.stringContaining("/reset-password?token=") }))
  })
  it("does not send twice within the cooldown", async () => {
    db.user.findUnique.mockResolvedValue(user())
    db.passwordResetToken.findFirst.mockResolvedValue({ id: "recent" })
    await requestPasswordReset("karim@rising.com")
    expect(sendMail).not.toHaveBeenCalled()
  })
  it("resets, marks the token used, revokes sessions and notifies", async () => {
    db.passwordResetToken.findUnique.mockResolvedValue({ id: "p1", userId: "u1", usedAt: null, expiresAt: new Date(Date.now() + 60_000), user: { email: "karim@rising.com" } })
    await resetPassword("raw", "new-password-123")
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: expect.objectContaining({ mustChangePassword: false }) })
    expect(db.refreshToken.updateMany).toHaveBeenCalled()
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ kind: "PASSWORD_CHANGED" }))
  })
  it("refuses a used token", async () => {
    db.passwordResetToken.findUnique.mockResolvedValue({ id: "p1", userId: "u1", usedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) })
    await expect(resetPassword("raw", "new-password-123")).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe("changePassword", () => {
  it("revokes other sessions and issues a fresh one with mustChangePassword cleared", async () => {
    db.user.findUnique.mockResolvedValue(user({ mustChangePassword: true }))
    db.user.update.mockResolvedValue(user({ mustChangePassword: false }))
    const s = await changePassword("u1", "right-password", "new-password-123")
    expect(db.refreshToken.updateMany).toHaveBeenCalled()
    expect(verifyAccessToken(s.accessToken).mustChangePassword).toBe(false)
  })
  it("refuses a wrong current password", async () => {
    db.user.findUnique.mockResolvedValue(user())
    await expect(changePassword("u1", "nope", "new-password-123")).rejects.toMatchObject({ statusCode: 401 })
  })
})
