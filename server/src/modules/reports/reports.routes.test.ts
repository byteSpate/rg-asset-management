import { describe, expect, it } from "vitest"

import { reportQuerySchema } from "./reports.routes"

describe("report query", () => {
  it("M2: refuses impossible dates instead of crashing or shifting them", () => {
    expect(reportQuerySchema.safeParse({ from: "2026-13-01" }).success).toBe(false)
    expect(reportQuerySchema.safeParse({ to: "2026-02-31" }).success).toBe(false)
    expect(reportQuerySchema.safeParse({ from: "2026-02-28" }).success).toBe(true)
  })
})
