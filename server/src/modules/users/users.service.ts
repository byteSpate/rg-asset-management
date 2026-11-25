import { env } from "../../config/env"
import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { nextNumber } from "../../core/ids"
import { sendMail } from "../../core/mailer"
import { coverageBlockers, type CoverageBlocker } from "../../core/coverage"
import { effectivePermissions, NEVER_FOR_EMPLOYEE } from "../../core/permissions"
import { invalidateAccess } from "../../core/permissions.service"
import type { Prisma } from "../../generated/prisma/client"
import type { Role } from "../../generated/prisma/enums"
import { AppError } from "../../middleware/errorHandler"
import { revokeAllUserTokens } from "../auth/auth.service"
import { generateTemporaryPassword, hashPassword } from "../auth/auth.utils"

export const normaliseEmail = (s: string) => s.trim().toLowerCase()
export const normaliseIdCode = (s: string) => s.trim().toUpperCase()

export const USER_SELECT = {
  id: true,
  idCode: true,
  fullName: true,
  email: true,
  phone: true,
  designation: true,
  role: true,
  departmentId: true,
  department: { select: { name: true, code: true } },
  isActive: true,
  deactivatedAt: true,
  mustChangePassword: true,
  inviteSentAt: true,
  lastLoginAt: true,
  createdAt: true,
} as const

export type UserAccount = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>

export interface CreateUserInput {
  fullName: string
  email: string
  idCode?: string | null
  role: Role
  departmentId: string
  phone?: string | null
  designation?: string | null
}

/**
 * The next generated ID Code that nobody has typed by hand (review #3). The
 * counter advances past taken codes, so one typed code can't wedge the series.
 */
export async function nextFreeUserCode(tx: Pick<Prisma.TransactionClient, "idCounter" | "setting" | "user">): Promise<string> {
  for (let i = 0; i < 1000; i++) {
    const code = await nextNumber(tx, "USR")
    if (!(await tx.user.findUnique({ where: { idCode: code }, select: { id: true } }))) return code
  }
  throw new AppError(500, "Couldn't find a free ID Code")
}

/** Throws 409 naming the clashing field, so the form can mark it. */
export async function assertUnique(
  db: Pick<Prisma.TransactionClient, "user">,
  fields: { email?: string; idCode?: string },
  exceptUserId?: string
): Promise<void> {
  const not = exceptUserId ? { NOT: { id: exceptUserId } } : {}
  if (fields.email && (await db.user.findFirst({ where: { email: fields.email, ...not }, select: { id: true } }))) {
    throw new AppError(409, "Another user already has this email", { field: "email" })
  }
  if (fields.idCode && (await db.user.findFirst({ where: { idCode: fields.idCode, ...not }, select: { id: true } }))) {
    throw new AppError(409, "Another user already has this ID Code", { field: "idCode" })
  }
}

async function assertDepartment(db: Pick<Prisma.TransactionClient, "department">, departmentId: string) {
  const d = await db.department.findUnique({ where: { id: departmentId }, select: { isActive: true } })
  if (!d || !d.isActive) throw new AppError(400, "Choose an active department", { field: "departmentId" })
}

/** The invite: a temporary password, changed at first sign-in (HRMS credentials flow). */
export async function sendInvite(user: { id: string; email: string; fullName: string }, temporaryPassword: string): Promise<boolean> {
  const link = `${env.APP_URL}/login`
  const result = await sendMail({
    to: user.email,
    kind: "CREDENTIALS",
    subject: "Your Rising Group Assets account",
    text: `Hello ${user.fullName},\n\nAn account has been created for you.\nSign in at ${link}\nEmail: ${user.email}\nTemporary password: ${temporaryPassword}\n\nYou'll be asked to choose a new password the first time you sign in.`,
    html: `<p>Hello ${user.fullName},</p><p>An account has been created for you.</p><p><a href="${link}">Sign in</a> with <b>${user.email}</b> and this temporary password: <code>${temporaryPassword}</code></p><p>You'll be asked to choose a new password the first time you sign in.</p>`,
    entity: "USER",
    entityId: user.id,
  })
  return result.status !== "FAILED"
}

/** Creates one user in a transaction, then emails the invite after commit (D-31: no background work). */
export async function createUser(input: CreateUserInput, actorId: string): Promise<UserAccount> {
  const email = normaliseEmail(input.email)
  const givenCode = input.idCode?.trim() ? normaliseIdCode(input.idCode) : null
  const temporaryPassword = generateTemporaryPassword()
  const passwordHash = await hashPassword(temporaryPassword)
  const user = await prisma.$transaction(async (tx) => {
    await assertDepartment(tx, input.departmentId)
    await assertUnique(tx, { email, idCode: givenCode ?? undefined })
    const idCode = givenCode ?? (await nextFreeUserCode(tx))
    const created = await tx.user.create({
      data: {
        idCode,
        email,
        fullName: input.fullName.trim(),
        role: input.role,
        departmentId: input.departmentId,
        phone: input.phone?.trim() || null,
        designation: input.designation?.trim() || null,
        passwordHash,
        mustChangePassword: true,
      },
      select: USER_SELECT,
    })
    await writeAudit(tx, { entity: "USER", entityId: created.id, action: "CREATE", changedBy: actorId, after: { email, idCode, role: input.role } })
    return created
  })
  if (await sendInvite(user, temporaryPassword)) {
    await prisma.user.update({ where: { id: user.id }, data: { inviteSentAt: new Date() } })
  }
  return { ...user, inviteSentAt: new Date() }
}

export interface UpdateUserPatch {
  fullName?: string
  email?: string
  idCode?: string
  role?: Role
  departmentId?: string
  phone?: string | null
  designation?: string | null
}

export async function updateUser(id: string, patch: UpdateUserPatch, actorId: string): Promise<UserAccount> {
  if (patch.role !== undefined || patch.departmentId !== undefined) {
    const current = await prisma.user.findUnique({ where: { id }, select: { role: true, departmentId: true, permissionOverrides: { select: { key: true, granted: true } } } })
    if (!current) throw new AppError(404, "User not found")
    const blockers = await coverageBlockers(id, {
      role: patch.role ?? current.role,
      departmentId: patch.departmentId ?? current.departmentId,
      overrides: current.permissionOverrides,
    })
    if (blockers.length > 0) throw new AppError(409, "Someone else must be able to do this person's steps first", { blockers })
  }
  const updated = await prisma.$transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id }, select: USER_SELECT })
    if (!before) throw new AppError(404, "User not found")
    const data: Prisma.UserUncheckedUpdateInput = {}
    if (patch.fullName !== undefined) data.fullName = patch.fullName.trim()
    if (patch.email !== undefined) data.email = normaliseEmail(patch.email)
    if (patch.idCode !== undefined) data.idCode = normaliseIdCode(patch.idCode)
    if (patch.role !== undefined) data.role = patch.role
    if (patch.departmentId !== undefined) {
      await assertDepartment(tx, patch.departmentId)
      data.departmentId = patch.departmentId
    }
    if (patch.phone !== undefined) data.phone = patch.phone?.trim() || null
    if (patch.designation !== undefined) data.designation = patch.designation?.trim() || null
    await assertUnique(tx, { email: data.email as string | undefined, idCode: data.idCode as string | undefined }, id)

    // Review Focus 2: becoming an Employee drops any price/vendor grant in the same transaction.
    if (patch.role === "EMPLOYEE") {
      const removed = await tx.userPermission.findMany({ where: { userId: id, key: { in: [...NEVER_FOR_EMPLOYEE] }, granted: true } })
      if (removed.length > 0) {
        await tx.userPermission.deleteMany({ where: { userId: id, key: { in: removed.map((r) => r.key) } } })
        for (const r of removed) {
          await writeAudit(tx, { entity: "USER_PERMISSION", entityId: id, action: "CLEAR", changedBy: actorId, after: { key: r.key }, note: "Role changed to Employee" })
        }
      }
    }
    const after = await tx.user.update({ where: { id }, data, select: USER_SELECT })
    await writeAudit(tx, { entity: "USER", entityId: id, action: "UPDATE", changedBy: actorId, before: pick(before, patch), after: pick(after, patch) })
    return after
  })
  invalidateAccess(id)
  return updated
}

function pick(row: Record<string, unknown>, patch: object): Prisma.InputJsonValue {
  return Object.fromEntries(Object.keys(patch).map((k) => [k, (row[k] ?? null) as Prisma.InputJsonValue]))
}

export type DeactivationBlocker = CoverageBlocker

/** Stages that would be left with nobody able to act if this user left (D-13). */
export function deactivationBlockers(userId: string): Promise<DeactivationBlocker[]> {
  return coverageBlockers(userId, null)
}

type DeactivationHook = (tx: Prisma.TransactionClient, userId: string, actorId: string) => Promise<void>
const hooks: DeactivationHook[] = []

/** P4 registers the auto-return of a leaver's items here. */
export function registerDeactivationHook(fn: DeactivationHook): void {
  hooks.push(fn)
}

export function __resetHooksForTests(): void {
  hooks.length = 0
}

export async function deactivateUser(id: string, actorId: string): Promise<void> {
  if (id === actorId) throw new AppError(400, "You can't deactivate your own account")
  const existing = await prisma.user.findUnique({ where: { id }, select: { isActive: true } })
  if (!existing) throw new AppError(404, "User not found")
  if (!existing.isActive) return
  const blockers = await deactivationBlockers(id)
  if (blockers.length > 0) {
    throw new AppError(409, "Someone else must be able to do this person's steps first", { blockers })
  }
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { isActive: false, deactivatedAt: new Date(), deactivatedBy: actorId } })
    for (const hook of hooks) await hook(tx, id, actorId)
    await writeAudit(tx, { entity: "USER", entityId: id, action: "DEACTIVATE", changedBy: actorId })
  }).catch((err: unknown) => {
    // A handover to this person at the same moment can deadlock with the leaver flow; Postgres aborts one side (P6 review).
    const code = (err as { code?: string }).code
    if (code === "P2034" || /deadlock/i.test(String((err as Error).message))) throw new AppError(409, "Something changed for this person at the same moment. Try again.")
    throw err
  })
  await revokeAllUserTokens(id)
  invalidateAccess(id)
}

export async function reactivateUser(id: string, actorId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const u = await tx.user.findUnique({ where: { id }, select: { id: true } })
    if (!u) throw new AppError(404, "User not found")
    await tx.user.update({ where: { id }, data: { isActive: true, deactivatedAt: null, deactivatedBy: null } })
    await writeAudit(tx, { entity: "USER", entityId: id, action: "REACTIVATE", changedBy: actorId })
  })
  invalidateAccess(id)
}

/** HRMS cooldown: one invite per minute per user. Issues a fresh temporary password. */
export const INVITE_COOLDOWN_MS = 60_000

export async function resendInvite(id: string, actorId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true, fullName: true, isActive: true, inviteSentAt: true } })
  if (!user) throw new AppError(404, "User not found")
  if (!user.isActive) throw new AppError(400, "This account is deactivated")
  if (user.inviteSentAt && Date.now() - user.inviteSentAt.getTime() < INVITE_COOLDOWN_MS) {
    throw new AppError(429, "An invite was sent less than a minute ago")
  }
  const temporaryPassword = generateTemporaryPassword()
  await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true } })
  await revokeAllUserTokens(id)
  if (await sendInvite(user, temporaryPassword)) {
    await prisma.user.update({ where: { id }, data: { inviteSentAt: new Date() } })
  }
  void actorId
}

export async function listUsers(filter: { q?: string; departmentId?: string; role?: Role; active?: boolean }): Promise<UserAccount[]> {
  const q = filter.q?.trim()
  return prisma.user.findMany({
    where: {
      ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
      ...(filter.role ? { role: filter.role } : {}),
      ...(filter.active !== undefined ? { isActive: filter.active } : {}),
      ...(q
        ? { OR: [{ fullName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { idCode: { contains: q, mode: "insensitive" } }] }
        : {}),
    },
    select: USER_SELECT,
    orderBy: [{ isActive: "desc" }, { fullName: "asc" }],
    take: 500,
  })
}

export async function getUser(id: string) {
  const user = await prisma.user.findUnique({ where: { id }, select: { ...USER_SELECT, permissionOverrides: { select: { key: true, granted: true } } } })
  if (!user) throw new AppError(404, "User not found")
  const { permissionOverrides, ...rest } = user
  return { ...rest, overrides: permissionOverrides, effective: [...effectivePermissions(user.role, permissionOverrides)].sort() }
}
