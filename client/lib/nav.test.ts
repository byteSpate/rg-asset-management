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

// ---- who may open which page (the guard in the signed-in layout) ----
import { canOpen } from "./nav"

const itManager = new Set<PermissionKey>(["requisition.create", "requisition.view_own", "requisition.it_decide", "requisition.view_all", "quotation.approve", "po.approve", "asset.view_all", "asset.manage", "vendor.view", "vendor.manage", "category.manage", "price.view", "report.view"])
const store = new Set<PermissionKey>(["requisition.create", "requisition.view_own", "receiving.manage", "asset.view_all", "vendor.view", "price.view"])
const management = new Set<PermissionKey>(["requisition.create", "requisition.view_own", "requisition.view_all", "asset.view_all", "vendor.view", "price.view", "report.view"])

test("an Employee is turned away from every page that isn't theirs, detail pages included", () => {
  for (const p of ["/reports", "/tracking", "/vendors", "/items", "/purchase-orders", "/purchase-orders/abc", "/receiving", "/receiving/abc", "/qc", "/qc/xyz", "/admin/users", "/admin/users/123", "/admin/users/import", "/admin/departments", "/admin/categories", "/admin/settings", "/admin/import"]) {
    assert.equal(canOpen(p, employee), false, p)
  }
})

test("an Employee can open their own pages", () => {
  for (const p of ["/", "/notifications", "/my-items", "/requisitions", "/requisitions/new", "/requisitions/abc", "/assets/abc"]) assert.equal(canOpen(p, employee), true, p)
})

test("each role opens its own pages and nobody else's", () => {
  assert.equal(canOpen("/reports", itManager), true)
  assert.equal(canOpen("/vendors", itManager), true)
  assert.equal(canOpen("/receiving", itManager), false)
  assert.equal(canOpen("/qc", itManager), false)
  assert.equal(canOpen("/admin/users", itManager), false)
  assert.equal(canOpen("/receiving/abc", store), true)
  assert.equal(canOpen("/reports", store), false)
  assert.equal(canOpen("/qc", store), false)
  assert.equal(canOpen("/admin/settings", admin), true)
})

test("a viewer who cannot write requisitions cannot open the new-requisition form, but can read the others", () => {
  const viewOnly = new Set<PermissionKey>(["requisition.view_all"])
  assert.equal(canOpen("/requisitions/new", viewOnly), false)
  assert.equal(canOpen("/requisitions/abc", viewOnly), true)
  assert.equal(canOpen("/requisitions", viewOnly), true)
})

test("whoever sees a section in the menu can always open it", () => {
  for (const perms of [employee, admin, itManager, store, management, new Set<PermissionKey>()]) {
    for (const item of visibleNav(perms)) assert.equal(canOpen(item.href, perms), true, item.href)
  }
})

test("purchase orders follow the server: prices AND (make or approve POs, or see every requisition); the Store cannot open one", () => {
  assert.equal(canOpen("/purchase-orders/abc", itManager), true)
  assert.equal(canOpen("/purchase-orders", itManager), true)
  assert.equal(canOpen("/purchase-orders/abc", management), true)
  assert.equal(canOpen("/purchase-orders/abc", store), false)
  assert.equal(canOpen("/purchase-orders/abc", employee), false)
  // Making POs without being allowed to see prices is not enough, just as on the server.
  assert.equal(canOpen("/purchase-orders", new Set<PermissionKey>(["po.manage"])), false)
  assert.equal(canOpen("/purchase-orders", new Set<PermissionKey>(["po.manage", "price.view"])), true)
})

test("a path only matches whole segments: /qcx is not /qc, and unknown pages are left to the server", () => {
  assert.equal(canOpen("/qcx", employee), true)
  assert.equal(canOpen("/reports-archive", employee), true)
  assert.equal(canOpen("/something-new", employee), true)
  assert.equal(canOpen("/reports/", employee), false)
  assert.equal(canOpen("/reports?x=1".split("?")[0]!, employee), false)
})
