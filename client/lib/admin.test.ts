import assert from "node:assert/strict"
import test from "node:test"

import { inviteStatus, onlySetup, setupItems, toggleInList } from "./admin"

test("toggleInList adds a missing value and removes a present one, keeping order", () => {
  assert.deepEqual(toggleInList(["IT_MANAGER"], "IT_OFFICER"), ["IT_MANAGER", "IT_OFFICER"])
  assert.deepEqual(toggleInList(["IT_MANAGER", "IT_OFFICER"], "IT_MANAGER"), ["IT_OFFICER"])
})

test("setupItems keeps only SETUP items from the waiting list", () => {
  const items = [
    { kind: "SETUP", refNo: "SETUP-1", title: "a", stageLabel: "Setup", since: "", href: "/" },
    { kind: "REQ", refNo: "REQ-2026-0001", title: "b", stageLabel: "x", since: "", href: "/" },
  ]
  assert.deepEqual(setupItems(items).map((i) => i.refNo), ["SETUP-1"])
})

test("inviteStatus reads the invite and sign-in dates", () => {
  assert.equal(inviteStatus({ inviteSentAt: null, lastLoginAt: null }), "Not sent")
  assert.equal(inviteStatus({ inviteSentAt: "2026-11-22", lastLoginAt: null }), "Invite sent")
  assert.equal(inviteStatus({ inviteSentAt: "2026-11-22", lastLoginAt: "2026-11-23" }), "Signed in")
})

test("onlySetup is true only for a non-empty list of setup items", () => {
  const setup = { kind: "SETUP", refNo: "SETUP-1", title: "a", stageLabel: "Setup", since: "", href: "/" }
  const req = { ...setup, kind: "REQ", refNo: "REQ-2026-0001" }
  assert.equal(onlySetup([setup]), true)
  assert.equal(onlySetup([setup, req]), false)
  assert.equal(onlySetup([]), false)
})
