import { env } from "../../config/env"
import prisma from "../../config/prisma"
import { sendMail } from "../../core/mailer"
import { AppError } from "../../middleware/errorHandler"
import type { Role } from "../../generated/prisma/enums"
import type { AccessTokenPayload } from "./auth.types"
import { generateOpaqueToken, hashPassword, hashToken, refreshLifetimeMs, signAccessToken, verifyPassword } from "./auth.utils"

/** What the client keeps about the signed-in person. */
export interface PublicUser {
  id: string
  idCode: string
  fullName: string
  email: string
  role: Role
  departmentId: string
  departmentName: string
  isActive: boolean
  mustChangePassword: boolean
}

export interface SessionResult {
  accessToken: string
  refreshToken: string
  user: PublicUser
}

export interface SessionContext {
  userAgent?: string | null
  ipAddress?: string | null
}

type UserRow = Omit<PublicUser, "departmentName"> & { passwordHash: string; department: { name: string } }

const USER_INCLUDE = { department: { select: { name: true } } } as const
const BAD_LOGIN = "Email or password is incorrect"

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function toPublicUser(u: UserRow): PublicUser {
  return {
    id: u.id,
    idCode: u.idCode,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    departmentId: u.departmentId,
    departmentName: u.department.name,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
  }
}

function tokenFor(u: Pick<UserRow, "id" | "role" | "departmentId" | "email" | "mustChangePassword">): string {
  const payload: AccessTokenPayload = {
    sub: u.id,
    role: u.role,
    departmentId: u.departmentId,
    email: u.email,
    mustChangePassword: u.mustChangePassword,
  }
  return signAccessToken(payload)
}

/**
 * A new session, or the next token in an existing one (HRMS rotation): the
 * session identity is carried forward so one device stays one entry in the
 * sign-in list.
 */
async function issueRefreshToken(
  userId: string,
  context: SessionContext,
  continuing?: { sessionId: string; startedAt: Date; userAgent: string | null }
): Promise<string> {
  const raw = generateOpaqueToken()
  const now = new Date()
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + refreshLifetimeMs()),
      ...(continuing
        ? { sessionId: continuing.sessionId, startedAt: continuing.startedAt, userAgent: continuing.userAgent }
        : { startedAt: now, userAgent: context.userAgent ?? null }),
      lastUsedAt: now,
      ipAddress: context.ipAddress ?? null,
    },
  })
  return raw
}

export async function revokeAllUserTokens(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } })
}

/** Unknown email, wrong password and deactivated account all get the same answer: none reveals which. */
export async function login(email: string, password: string, context: SessionContext = {}): Promise<SessionResult> {
  const user = (await prisma.user.findUnique({ where: { email: normaliseEmail(email) }, include: USER_INCLUDE })) as UserRow | null
  if (!user || !(await verifyPassword(password, user.passwordHash)) || !user.isActive) {
    throw new AppError(401, BAD_LOGIN)
  }
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  const refreshToken = await issueRefreshToken(user.id, context)
  return { accessToken: tokenFor(user), refreshToken, user: toPublicUser(user) }
}

export async function refresh(raw: string, context: SessionContext = {}): Promise<SessionResult> {
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(raw) }, include: { user: { include: USER_INCLUDE } } })
  if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
    throw new AppError(401, "Your session has ended. Please sign in again.")
  }
  const user = stored.user as unknown as UserRow
  if (!user.isActive) throw new AppError(401, "Your session has ended. Please sign in again.")
  await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } })
  const refreshToken = await issueRefreshToken(user.id, context, {
    sessionId: stored.sessionId,
    startedAt: stored.startedAt,
    userAgent: stored.userAgent,
  })
  return { accessToken: tokenFor(user), refreshToken, user: toPublicUser(user) }
}

export async function logout(raw: string): Promise<void> {
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(raw) } })
  if (stored) await prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } })
}

export async function getMe(userId: string): Promise<PublicUser> {
  const user = (await prisma.user.findUnique({ where: { id: userId }, include: USER_INCLUDE })) as UserRow | null
  if (!user) throw new AppError(404, "User not found")
  return toPublicUser(user)
}

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000
/** One reset email per minute per account — the cheap guard against mail-bombing (HRMS). */
export const TOKEN_COOLDOWN_MS = 60_000

export async function requestPasswordReset(emailInput: string): Promise<void> {
  const email = normaliseEmail(emailInput)
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user || !user.isActive) return
  const recent = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, createdAt: { gt: new Date(Date.now() - TOKEN_COOLDOWN_MS) } },
    select: { id: true },
  })
  if (recent) return
  const raw = generateOpaqueToken()
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) },
  })
  const link = `${env.APP_URL}/reset-password?token=${raw}`
  await sendMail({
    to: email,
    kind: "PASSWORD_RESET",
    subject: "Reset your Rising Group Assets password",
    text: `Use this link within one hour to set a new password:\n${link}\n\nIf you didn't ask for this, ignore this email.`,
    html: `<p>Use this link within one hour to set a new password:</p><p><a href="${link}">Reset password</a></p><p>If you didn't ask for this, ignore this email.</p>`,
    entity: "USER",
    entityId: user.id,
  })
}

async function sendPasswordChanged(to: string, userId: string): Promise<void> {
  await sendMail({
    to,
    kind: "PASSWORD_CHANGED",
    subject: "Your Rising Group Assets password was changed",
    text: "Your password was just changed. If this wasn't you, contact your System Administrator now.",
    html: "<p>Your password was just changed. If this wasn't you, contact your System Administrator now.</p>",
    entity: "USER",
    entityId: userId,
  })
}

export async function resetPassword(rawToken: string, newPassword: string): Promise<void> {
  const stored = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: { select: { email: true } } },
  })
  if (!stored || stored.usedAt || stored.expiresAt.getTime() < Date.now()) {
    throw new AppError(400, "This reset link is invalid or has expired")
  }
  await prisma.user.update({
    where: { id: stored.userId },
    data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false },
  })
  await prisma.passwordResetToken.update({ where: { id: stored.id }, data: { usedAt: new Date() } })
  await revokeAllUserTokens(stored.userId)
  if (stored.user?.email) await sendPasswordChanged(stored.user.email, stored.userId)
}

/** Signs out every other session and starts a fresh one for the caller. */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  context: SessionContext = {}
): Promise<SessionResult> {
  const user = (await prisma.user.findUnique({ where: { id: userId }, include: USER_INCLUDE })) as UserRow | null
  if (!user || !user.isActive) throw new AppError(401, "Your session has ended. Please sign in again.")
  if (!(await verifyPassword(currentPassword, user.passwordHash))) throw new AppError(401, "Current password is incorrect")
  const updated = (await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false },
    include: USER_INCLUDE,
  })) as UserRow
  await revokeAllUserTokens(userId)
  const refreshToken = await issueRefreshToken(userId, context)
  const changed = { ...updated, mustChangePassword: false }
  await sendPasswordChanged(user.email, userId)
  return { accessToken: tokenFor(changed), refreshToken, user: toPublicUser(changed) }
}
