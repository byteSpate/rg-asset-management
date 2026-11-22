import type { NavItem } from "./nav"
import { can, type PermissionKey } from "./permissions"

export interface Command {
  id: string
  label: string
  group: "Go to" | "Actions"
  keywords: string[]
  href?: string
  run?: () => void
}

/** The ⌘K list: every visible section, plus the actions this person may take. */
export function buildCommands(perms: ReadonlySet<PermissionKey>, nav: NavItem[], actions: { onSignOut: () => void }): Command[] {
  const goTo: Command[] = nav.map((i) => ({ id: `go:${i.href}`, label: i.label, group: "Go to", keywords: [i.label.toLowerCase()], href: i.href }))
  const acts: Command[] = []
  if (can(perms, "user.manage")) acts.push({ id: "act:new-user", label: "New user", group: "Actions", keywords: ["create", "add", "invite"], href: "/admin/users?new=1" })
  acts.push({ id: "act:change-password", label: "Change password", group: "Actions", keywords: ["password"], href: "/change-password" })
  acts.push({ id: "act:sign-out", label: "Sign out", group: "Actions", keywords: ["logout", "log out"], run: actions.onSignOut })
  return [...goTo, ...acts]
}
