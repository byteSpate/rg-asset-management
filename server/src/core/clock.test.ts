import { describe, expect, it } from "vitest"

import { DHAKA_TZ, dhakaDateKey, dhakaYear } from "./clock"

describe("Dhaka clock", () => {
  it("uses Asia/Dhaka", () => expect(DHAKA_TZ).toBe("Asia/Dhaka"))
  it("rolls the year at Dhaka midnight, not UTC midnight", () => {
    expect(dhakaYear(new Date("2026-12-31T18:30:00Z"))).toBe(2027)
    expect(dhakaYear(new Date("2026-12-31T17:59:00Z"))).toBe(2026)
  })
  it("formats the Dhaka calendar date as YYYY-MM-DD", () => {
    expect(dhakaDateKey(new Date("2026-11-21T18:30:00Z"))).toBe("2026-11-22")
    expect(dhakaDateKey(new Date("2026-11-21T17:59:00Z"))).toBe("2026-11-21")
  })
})
