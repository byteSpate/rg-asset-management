import { RiBuilding2Line, RiHome5Line, RiNotification3Line, RiSettings3Line, RiTeamLine, type RemixiconComponentType } from "@remixicon/react"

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
  { href: "/admin/users", label: "Users", icon: RiTeamLine, anyOf: ["user.manage"] },
  { href: "/admin/departments", label: "Departments", icon: RiBuilding2Line, anyOf: ["user.manage"] },
  { href: "/admin/settings", label: "Settings", icon: RiSettings3Line, anyOf: ["settings.manage"] },
]

export function visibleNav(perms: ReadonlySet<PermissionKey>): NavItem[] {
  return NAV_ITEMS.filter((i) => can(perms, ...i.anyOf))
}
