import { RiBuilding2Line, RiFileList3Line, RiShoppingCart2Line, RiStore2Line, RiHome5Line, RiArchiveStackLine, RiBarChartBoxLine, RiUploadCloud2Line, RiInboxArchiveLine, RiUserReceived2Line, RiNotification3Line, RiShieldCheckLine, RiPriceTag3Line, RiRadarLine, RiSettings3Line, RiTeamLine, type RemixiconComponentType } from "@remixicon/react"

import { can, type PermissionKey } from "./permissions"

export interface NavItem {
  href: string
  label: string
  icon: RemixiconComponentType
  /** Shown when the person holds any of these; [] = everyone signed in. */
  anyOf: PermissionKey[]
}

/** P0 sections. Later phases add Requisitions, Quotations, POs, Store, Items, Vendors, Reports. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: RiHome5Line, anyOf: [] },
  { href: "/notifications", label: "Notifications", icon: RiNotification3Line, anyOf: [] },
  { href: "/my-items", label: "My items", icon: RiUserReceived2Line, anyOf: [] },
  {
    href: "/requisitions",
    label: "Requisitions",
    icon: RiFileList3Line,
    anyOf: ["requisition.create", "requisition.view_all", "requisition.dept_review", "requisition.dept_review_any", "requisition.it_decide", "quotation.manage", "quotation.approve", "po.manage", "po.approve"],
  },
  { href: "/tracking", label: "Tracking", icon: RiRadarLine, anyOf: ["requisition.view_all"] },
  { href: "/purchase-orders", label: "Purchase orders", icon: RiShoppingCart2Line, anyOf: ["po.manage", "po.approve"] },
  { href: "/receiving", label: "Receiving", icon: RiInboxArchiveLine, anyOf: ["receiving.manage"] },
  { href: "/qc", label: "QC", icon: RiShieldCheckLine, anyOf: ["qc.inspect"] },
  { href: "/items", label: "Items", icon: RiArchiveStackLine, anyOf: ["asset.view_all"] },
  { href: "/vendors", label: "Vendors", icon: RiStore2Line, anyOf: ["vendor.view"] },
  { href: "/reports", label: "Reports", icon: RiBarChartBoxLine, anyOf: ["report.view"] },
  { href: "/admin/import", label: "Go-live import", icon: RiUploadCloud2Line, anyOf: ["import.run"] },
  { href: "/admin/users", label: "Users", icon: RiTeamLine, anyOf: ["user.manage"] },
  { href: "/admin/departments", label: "Departments", icon: RiBuilding2Line, anyOf: ["user.manage"] },
  { href: "/admin/categories", label: "Categories", icon: RiPriceTag3Line, anyOf: ["category.manage"] },
  { href: "/admin/settings", label: "Settings", icon: RiSettings3Line, anyOf: ["settings.manage"] },
]

export function visibleNav(perms: ReadonlySet<PermissionKey>): NavItem[] {
  return NAV_ITEMS.filter((i) => can(perms, ...i.anyOf))
}

/**
 * Pages that need more than being signed in, beyond the menu: the detail and sub-pages of each section.
 * The longest matching prefix wins (a later rule beats an earlier one of the same length); a page not listed here is left to the server, which still decides.
 * The server is the authority on every request; this only turns people away from a page they cannot use,
 * instead of showing it broken.
 */
const NEW_REQUISITION: PermissionKey[] = ["requisition.create"]
const ROUTE_RULES: { prefix: string; anyOf: PermissionKey[]; /** Also required, on top of one of `anyOf`. */ allOf?: PermissionKey[] }[] = [
  ...NAV_ITEMS.filter((i) => i.href !== "/" && i.anyOf.length > 0).map((i) => ({ prefix: i.href, anyOf: i.anyOf })),
  // The server's rule for reading a PO: prices, and also making or approving POs, or seeing every requisition.
  { prefix: "/purchase-orders", anyOf: ["po.manage", "po.approve", "requisition.view_all"], allOf: ["price.view"] },
  { prefix: "/requisitions/new", anyOf: NEW_REQUISITION },
  { prefix: "/admin/users/import", anyOf: ["user.manage"] },
]

export function canOpen(pathname: string, perms: ReadonlySet<PermissionKey>): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
  let best: (typeof ROUTE_RULES)[number] | undefined
  for (const r of ROUTE_RULES) {
    if ((path === r.prefix || path.startsWith(`${r.prefix}/`)) && (!best || r.prefix.length >= best.prefix.length)) best = r
  }
  return best ? can(perms, ...best.anyOf) && (best.allOf ?? []).every((k) => perms.has(k)) : true
}
