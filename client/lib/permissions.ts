/**
 * Hand-mirrored from server/src/core/permissions.ts — keep both in sync.
 * The client uses permissions only to show or hide navigation; the server is
 * the authority on every request.
 */
export const PERMISSION_KEYS = [
  "requisition.create", "requisition.view_own", "requisition.dept_review", "requisition.dept_review_any",
  "requisition.it_decide", "requisition.view_all", "quotation.manage", "quotation.approve", "po.manage", "po.approve",
  "receiving.manage", "qc.inspect", "asset.view_all", "asset.manage", "asset.retire", "asset.useful_life",
  "assignment.manage", "vendor.view", "vendor.manage", "category.manage", "price.view", "report.view",
  "report.purchase", "user.manage", "settings.manage", "import.run",
] as const

export type PermissionKey = (typeof PERMISSION_KEYS)[number]

/** True when the person holds ANY of `anyOf`; true for an empty list (signed-in is enough). */
export function can(perms: ReadonlySet<PermissionKey>, ...anyOf: PermissionKey[]): boolean {
  return anyOf.length === 0 || anyOf.some((k) => perms.has(k))
}

/** Plain-English names for the permission matrix. */
export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  "requisition.create": "Write requisitions",
  "requisition.view_own": "See own requisitions",
  "requisition.dept_review": "Check requisitions from own department",
  "requisition.dept_review_any": "Check requisitions from any department (HR fallback)",
  "requisition.it_decide": "Approve or reject requisitions (IT decision)",
  "requisition.view_all": "See every requisition",
  "quotation.manage": "Record and compare quotations",
  "quotation.approve": "Approve the chosen quotation",
  "po.manage": "Make Purchase Orders",
  "po.approve": "Approve and send Purchase Orders",
  "receiving.manage": "Receive deliveries",
  "qc.inspect": "Quality-check new items",
  "asset.view_all": "See every item",
  "asset.manage": "Edit item details",
  "asset.retire": "Retire items",
  "asset.useful_life": "Set useful life",
  "assignment.manage": "Hand over and take back items",
  "vendor.view": "See vendors",
  "vendor.manage": "Edit the vendor list",
  "category.manage": "Edit item categories",
  "price.view": "See prices and costs",
  "report.view": "Download reports",
  "report.purchase": "Download purchase reports",
  "user.manage": "Manage users and departments",
  "settings.manage": "Change settings",
  "import.run": "Run go-live imports",
}
