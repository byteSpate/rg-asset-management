import assert from "node:assert/strict"
import test from "node:test"

import { daysSince, formatDate, formatDateTime } from "./dates"

test("daysSince counts Dhaka calendar days", () => {
  assert.equal(daysSince("2026-11-21T18:30:00Z", new Date("2026-11-22T17:00:00Z")), 0) // both 22 Nov in Dhaka
  assert.equal(daysSince("2026-11-21T17:00:00Z", new Date("2026-11-22T06:00:00Z")), 1)
  assert.equal(daysSince("2026-11-01T06:00:00Z", new Date("2026-11-22T06:00:00Z")), 21)
})

test("daysSince never goes negative for a future time", () => {
  assert.equal(daysSince("2026-11-30T00:00:00Z", new Date("2026-11-22T06:00:00Z")), 0)
})

test("formatDate shows 22 Nov 2026 in Dhaka", () => {
  assert.equal(formatDate("2026-11-22T06:00:00Z"), "22 Nov 2026")
  assert.equal(formatDate("2026-11-21T18:30:00Z"), "22 Nov 2026")
})

test("waitedLabel says today, 1 day, n days", async () => {
  const { waitedLabel } = await import("./dates")
  const now = new Date("2026-11-22T06:00:00Z")
  assert.equal(waitedLabel("2026-11-22T01:00:00Z", now), "today")
  assert.equal(waitedLabel("2026-11-21T06:00:00Z", now), "1 day")
  assert.equal(waitedLabel("2026-11-18T06:00:00Z", now), "4 days")
})

test("formatDateTime adds the Dhaka time, 12-hour with AM/PM, no seconds", () => {
  assert.equal(formatDateTime("2026-11-22T06:00:00Z"), "22 Nov 2026, 12:00 PM")
  assert.equal(formatDateTime("2026-11-22T09:45:30Z"), "22 Nov 2026, 3:45 PM")
  assert.equal(formatDateTime("2026-11-21T18:05:00Z"), "22 Nov 2026, 12:05 AM") // just after midnight in Dhaka
  assert.equal(formatDateTime("2026-11-22T03:07:00Z"), "22 Nov 2026, 9:07 AM")
})
