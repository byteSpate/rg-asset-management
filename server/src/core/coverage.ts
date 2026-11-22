import prisma from "../config/prisma"
import type { Role } from "../generated/prisma/enums"
import { effectivePermissions, STAGE_CRITICAL_KEYS, type PermissionKey, type PermissionOverride } from "./permissions"
import { holdersOf } from "./permissions.service"

/**
 * Keys that must always have at least one active holder: the stage-critical
 * ones (D-13) plus user.manage, so the last admin can't lock everyone out.
 */
export const GUARDED_KEYS: readonly PermissionKey[] = [...STAGE_CRITICAL_KEYS, "user.manage"]

export interface CoverageBlocker {
  key: PermissionKey
  departmentId?: string
}

/** What the user will look like after a change; null = deactivated. */
export type AfterChange = { role: Role; departmentId: string; overrides: readonly PermissionOverride[] } | null

/**
 * Which stages would be left with nobody able to act if this user changed to
 * `after`. Used by deactivation, role/department changes and permission
 * removals alike (review #1).
 */
export async function coverageBlockers(userId: string, after: AfterChange): Promise<CoverageBlocker[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, departmentId: true, isActive: true, permissionOverrides: { select: { key: true, granted: true } } },
  })
  if (!user || !user.isActive) return []
  const now = effectivePermissions(user.role, user.permissionOverrides)
  const later = after ? effectivePermissions(after.role, after.overrides) : new Set<PermissionKey>()

  const blockers: CoverageBlocker[] = []
  for (const key of GUARDED_KEYS) {
    if (now.has(key) && !later.has(key) && (await holdersOf(key, { excludeUserId: userId })).length === 0) blockers.push({ key })
  }
  // Department review: losing the key, or taking it to another department, both leave the old one uncovered.
  const leavesDept = now.has("requisition.dept_review") && (!later.has("requisition.dept_review") || after?.departmentId !== user.departmentId)
  if (leavesDept) {
    const others = await holdersOf("requisition.dept_review", { departmentId: user.departmentId, excludeUserId: userId })
    const fallback = await holdersOf("requisition.dept_review_any", { excludeUserId: userId })
    if (others.length === 0 && fallback.length === 0 && !later.has("requisition.dept_review_any")) {
      blockers.push({ key: "requisition.dept_review", departmentId: user.departmentId })
    }
  }
  return blockers
}
