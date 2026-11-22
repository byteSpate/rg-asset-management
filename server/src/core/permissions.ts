import type { Role } from "../generated/prisma/enums"

/** Every permission key (02-architecture §5). The client mirrors this list. */
export const PERMISSION_KEYS = [
  "requisition.create",
  "requisition.view_own",
  "requisition.dept_review",
  "requisition.dept_review_any",
  "requisition.it_decide",
  "requisition.view_all",
  "quotation.manage",
  "quotation.approve",
  "po.manage",
  "po.approve",
  "receiving.manage",
  "qc.inspect",
  "asset.view_all",
  "asset.manage",
  "asset.retire",
  "asset.useful_life",
  "assignment.manage",
  "vendor.view",
  "vendor.manage",
  "category.manage",
  "price.view",
  "report.view",
  "report.purchase",
  "user.manage",
  "settings.manage",
  "import.run",
] as const

export type PermissionKey = (typeof PERMISSION_KEYS)[number]

export function isPermissionKey(key: string): key is PermissionKey {
  return (PERMISSION_KEYS as readonly string[]).includes(key)
}

/** SRS §6.5: employees never see vendors or prices for their requisition — not even by grant (D-17). */
export const NEVER_FOR_EMPLOYEE = ["price.view", "vendor.view"] as const satisfies readonly PermissionKey[]

/** A stage nobody can act on stalls every requisition at it — the deactivation guard protects these. */
export const STAGE_CRITICAL_KEYS = [
  "requisition.it_decide",
  "quotation.approve",
  "po.approve",
  "receiving.manage",
  "qc.inspect",
  "assignment.manage",
] as const satisfies readonly PermissionKey[]

const STAFF: readonly PermissionKey[] = ["requisition.create", "requisition.view_own"]

export const ROLE_DEFAULTS: Record<Role, readonly PermissionKey[]> = {
  EMPLOYEE: [...STAFF],
  DEPT_REVIEWER: [...STAFF, "requisition.dept_review"],
  IT_MANAGER: [
    ...STAFF,
    "requisition.it_decide", "requisition.view_all", "quotation.approve", "po.approve",
    "asset.view_all", "asset.manage", "asset.retire", "asset.useful_life",
    "vendor.view", "vendor.manage", "category.manage", "price.view", "report.view", "report.purchase",
  ],
  IT_OFFICER: [...STAFF, "assignment.manage", "asset.view_all", "asset.manage"],
  PROCUREMENT: [...STAFF, "quotation.manage", "po.manage", "vendor.view", "price.view", "report.view", "report.purchase"],
  STORE: [...STAFF, "receiving.manage", "asset.view_all", "vendor.view", "price.view"],
  QC: [...STAFF, "qc.inspect", "asset.view_all"],
  FINANCE: [...STAFF, "asset.view_all", "report.view"],
  MANAGEMENT: [...STAFF, "requisition.view_all", "asset.view_all", "vendor.view", "price.view", "report.view", "report.purchase"],
  SYS_ADMIN: [
    "user.manage", "settings.manage", "import.run", "category.manage", "requisition.view_all",
    "asset.view_all", "vendor.view", "price.view", "report.view", "report.purchase",
  ],
}

export interface PermissionOverride {
  key: string
  granted: boolean
}

/** role defaults ∪ granted − removed; Employees can never hold NEVER_FOR_EMPLOYEE. Unknown keys are ignored. */
export function effectivePermissions(role: Role, overrides: readonly PermissionOverride[]): Set<PermissionKey> {
  const set = new Set<PermissionKey>(ROLE_DEFAULTS[role])
  for (const o of overrides) {
    if (!isPermissionKey(o.key)) continue
    if (o.granted) set.add(o.key)
    else set.delete(o.key)
  }
  if (role === "EMPLOYEE") for (const k of NEVER_FOR_EMPLOYEE) set.delete(k)
  return set
}
