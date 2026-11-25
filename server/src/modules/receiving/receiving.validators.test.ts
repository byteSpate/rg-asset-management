import { describe, expect, it } from "vitest"

import { receiveSchema } from "./receiving.validators"

describe("receiveSchema", () => {
  it("accepts a plain delivery", () => {
    expect(receiveSchema.safeParse({ units: [{ serialNumber: "A1" }] }).success).toBe(true)
  })
  it("refuses an invoice dated in the future", () => {
    const r = receiveSchema.safeParse({ invoiceDate: "2999-01-01", units: [{ serialNumber: "A1" }] })
    expect(r.success).toBe(false)
  })
  it("refuses a delivery with no units and a total with 3 decimals", () => {
    expect(receiveSchema.safeParse({ units: [] }).success).toBe(false)
    expect(receiveSchema.safeParse({ invoiceTotal: 1.234, units: [{}] }).success).toBe(false)
  })
})
