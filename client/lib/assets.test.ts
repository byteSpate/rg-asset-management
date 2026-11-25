import assert from "node:assert/strict"
import test from "node:test"

import { lifeBar, usefulLifeEnd } from "./assets"

test("lifeBar: share used and time left, in Dhaka days", () => {
  const now = new Date("2026-07-11T06:00:00Z")
  const b = lifeBar("2026-01-10", "2027-01-10", now)
  assert.equal(b.daysLeft, 183)
  assert.ok(b.used > 0.49 && b.used < 0.51)
  assert.equal(b.label, "6 months left")
  assert.equal(lifeBar("2026-01-10", "2026-07-20", now).label, "9 days left")
  const over = lifeBar("2025-01-10", "2026-01-10", now)
  assert.equal(over.used, 1)
  assert.equal(over.label, "Ended")
})

test("usefulLifeEnd adds months to the purchase date", () => {
  assert.equal(usefulLifeEnd("2026-01-31", 1), "2026-02-28")
  assert.equal(usefulLifeEnd("2026-11-25", 36), "2029-11-25")
  assert.equal(usefulLifeEnd(null, 36), null)
})
