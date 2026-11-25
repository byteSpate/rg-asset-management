import { describe, expect, it } from "vitest"

import { addMonthsDhaka, formatAssetTag } from "./asset.tag"

describe("asset tags", () => {
  it("pads to five digits", () => {
    expect(formatAssetTag("RG-AST", 1)).toBe("RG-AST-00001")
    expect(formatAssetTag("RG-AST", 123456)).toBe("RG-AST-123456")
  })
  it("adds calendar months, clamping to the month's end", () => {
    expect(addMonthsDhaka(new Date("2026-01-31T06:00:00Z"), 1).toISOString()).toBe("2026-02-28T06:00:00.000Z")
    expect(addMonthsDhaka(new Date("2026-11-25T06:00:00Z"), 12).toISOString()).toBe("2027-11-25T06:00:00.000Z")
  })
})
