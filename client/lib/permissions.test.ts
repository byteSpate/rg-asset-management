import assert from "node:assert/strict"
import test from "node:test"

import { can, PERMISSION_KEYS } from "./permissions"

test("can() is true when any key is held", () => {
  const perms = new Set(["user.manage"] as const)
  assert.equal(can(perms, "settings.manage", "user.manage"), true)
  assert.equal(can(perms, "settings.manage"), false)
})

test("can() with no keys is true (signed-in only)", () => {
  assert.equal(can(new Set(), ...[]), true)
})

test("mirrors the server's 26 keys", () => {
  assert.equal(PERMISSION_KEYS.length, 26)
  assert.ok(PERMISSION_KEYS.includes("requisition.dept_review_any"))
})
