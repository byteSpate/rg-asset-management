import prisma from "../config/prisma"
import type { Role } from "../generated/prisma/enums"
import { AppError } from "../middleware/errorHandler"
import { writeAudit } from "./audit"
import { coverageBlockers, GUARDED_KEYS } from "./coverage"
import { effectivePermissions, NEVER_FOR_EMPLOYEE, type PermissionKey } from "./permissions"

export interface Access {
  isActive: boolean
  role: Role
  departmentId: string
  permissions: Set<PermissionKey>
}

/**
 * Cached per function instance for 30 s. That is the longest a revoke or a
 * deactivation can take to bite (Review Focus 1). invalidateAccess() makes it
 * immediate on the instance that made the change.
 */
const TTL_MS = 30_000
const cache = new Map<string, { value: Access; expiresAt: number }>()

const NO_ACCESS: Access = { isActive: false, role: "EMPLOYEE", departmentId: "", permissions: new Set() }

export async function getAccess(userId: string): Promise<Access> {
  const hit = cache.get(userId)
  if (hit && hit.expiresAt > Date.now()) return hit.value
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, departmentId: true, isActive: true, permissionOverrides: { select: { key: true, granted: true } } },
  })
  const value: Access = user
    ? {
        isActive: user.isActive,
        role: user.role,
        departmentId: user.departmentId,
        permissions: effectivePermissions(user.role, user.permissionOverrides),
      }
    : NO_ACCESS
  cache.set(userId, { value, expiresAt: Date.now() + TTL_MS })
  return value
}

export function invalidateAccess(userId: string): void {
  cache.delete(userId)
}

/** Set (true/false) or clear (null) one per-user override. */
export async function setOverride(userId: string, key: PermissionKey, granted: boolean | null, actorId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  if (!user) throw new AppError(404, "User not found")
  if (granted === true && user.role === "EMPLOYEE" && (NEVER_FOR_EMPLOYEE as readonly string[]).includes(key)) {
    throw new AppError(400, "This permission can't be given to an Employee")
  }
  if (granted !== true && (GUARDED_KEYS as readonly string[]).concat("requisition.dept_review").includes(key)) {
    const full = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, departmentId: true, permissionOverrides: { select: { key: true, granted: true } } } })
    const others = (full?.permissionOverrides ?? []).filter((o) => o.key !== key)
    const overrides = granted === null ? others : [...others, { key, granted: false }]
    const blockers = await coverageBlockers(userId, { role: user.role, departmentId: full?.departmentId ?? "", overrides })
    if (blockers.length > 0) throw new AppError(409, "Someone else must be able to do this first", { blockers })
  }
  await prisma.$transaction(async (tx) => {
    if (granted === null) {
      await tx.userPermission.deleteMany({ where: { userId, key } })
    } else {
      await tx.userPermission.upsert({
        where: { userId_key: { userId, key } },
        update: { granted, updatedBy: actorId },
        create: { userId, key, granted, updatedBy: actorId },
      })
    }
    await writeAudit(tx, {
      entity: "USER_PERMISSION",
      entityId: userId,
      action: granted === null ? "CLEAR" : granted ? "GRANT" : "REVOKE",
      changedBy: actorId,
      after: { key, granted },
    })
  })
  invalidateAccess(userId)
}

/** Active users whose effective permissions include `key`. A full scan is fine at pilot scale (hundreds of users). */
export async function holdersOf(
  key: PermissionKey,
  opts: { departmentId?: string; excludeUserId?: string } = {}
): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { isActive: true, ...(opts.departmentId ? { departmentId: opts.departmentId } : {}) },
    select: { id: true, role: true, permissionOverrides: { select: { key: true, granted: true } } },
    orderBy: { id: "asc" },
  })
  return users
    .filter((u) => u.id !== opts.excludeUserId && effectivePermissions(u.role, u.permissionOverrides).has(key))
    .map((u) => u.id)
}
