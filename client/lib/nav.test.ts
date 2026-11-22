import assert from "node:assert/strict"
import test from "node:test"

import { buildCommands } from "./commands"
import { NAV_ITEMS, visibleNav } from "./nav"
import type { PermissionKey } from "./permissions"

const admin = new Set<PermissionKey>(["user.manage", "settings.manage"])
const employee = new Set<PermissionKey>(["requisition.create", "requisition.view_own"])

test("visibleNav hides Users, Departments and Settings for an Employee", () => {
  assert.deepEqual(visibleNav(employee).map((i) => i.label), ["Home", "Notifications"])
})

test("visibleNav shows admin sections to an admin", () => {
  assert.deepEqual(visibleNav(admin).map((i) => i.label), NAV_ITEMS.map((i) => i.label))
})

test("buildCommands includes every visible nav item exactly once under 'Go to'", () => {
  const cmds = buildCommands(admin, visibleNav(admin), { onSignOut: () => {} })
  const goTo = cmds.filter((c) => c.group === "Go to").map((c) => c.href)
  assert.deepEqual(goTo, visibleNav(admin).map((i) => i.href))
})

test("buildCommands omits 'New user' without user.manage", () => {
  const labels = buildCommands(employee, visibleNav(employee), { onSignOut: () => {} }).map((c) => c.label)
  assert.equal(labels.includes("New user"), false)
  assert.ok(labels.includes("Change password"))
  assert.ok(labels.includes("Sign out"))
})
