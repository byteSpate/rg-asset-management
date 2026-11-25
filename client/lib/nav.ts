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
