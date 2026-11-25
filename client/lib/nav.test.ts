import assert from "node:assert/strict"
import test from "node:test"

import { buildCommands } from "./commands"
import { NAV_ITEMS, visibleNav } from "./nav"
import type { PermissionKey } from "./permissions"

const admin = new Set<PermissionKey>(["user.manage", "settings.manage"])
const employee = new Set<PermissionKey>(["requisition.create", "requisition.view_own"])

test("an Employee sees Requisitions but not Tracking or the admin sections", () => {
  assert.deepEqual(visibleNav(employee).map((i) => i.label), ["Home", "Notifications", "My items", "Requisitions"])
})

test("visibleNav shows admin sections to an admin", () => {
  assert.deepEqual(visibleNav(admin).map((i) => i.label), ["Home", "Notifications", "My items", "Users", "Departments", "Settings"])
})

test("someone holding every key sees every section", () => {
  const everything = new Set(NAV_ITEMS.flatMap((i) => i.anyOf))
  assert.deepEqual(visibleNav(everything).map((i) => i.label), NAV_ITEMS.map((i) => i.label))
})

test("Procurement sees Vendors and Purchase orders; an Employee sees neither", () => {
  const proc = new Set<PermissionKey>(["requisition.create", "quotation.manage", "po.manage", "vendor.view", "price.view"])
  const labels = visibleNav(proc).map((i) => i.label)
  assert.ok(labels.includes("Vendors") && labels.includes("Purchase orders"))
  const emp = visibleNav(employee).map((i) => i.label)
  assert.ok(!emp.includes("Vendors") && !emp.includes("Purchase orders"))
})

test("Tracking needs requisition.view_all", () => {
  assert.ok(visibleNav(new Set<PermissionKey>(["requisition.view_all"])).some((i) => i.label === "Tracking"))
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

test("the Store sees Receiving and QC sees QC; neither sees the other's", () => {
  const store = visibleNav(new Set<PermissionKey>(["requisition.create", "receiving.manage"])).map((i) => i.label)
  const qc = visibleNav(new Set<PermissionKey>(["requisition.create", "qc.inspect"])).map((i) => i.label)
  assert.ok(store.includes("Receiving") && !store.includes("QC"))
  assert.ok(qc.includes("QC") && !qc.includes("Receiving"))
})
