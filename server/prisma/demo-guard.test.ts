import { describe, expect, it } from "vitest"
import { assertDemoDatabase } from "./demo-guard"

const url = (db: string) => `postgresql://u:p@host:5432/${db}`

describe("assertDemoDatabase", () => {
  it("allows *_test and *_local databases", () => {
    expect(assertDemoDatabase(url("assets_test"), undefined)).toBe("assets_test")
    expect(assertDemoDatabase(url("assets_local"), undefined)).toBe("assets_local")
  })

  it("refuses any other database", () => {
    expect(() => assertDemoDatabase(url("neondb"), undefined)).toThrow(/Refusing/)
  })

  it("allows another database only when DEMO_SEED_DATABASE names it exactly", () => {
    expect(assertDemoDatabase(url("neondb"), "neondb")).toBe("neondb")
    expect(() => assertDemoDatabase(url("neondb"), "otherdb")).toThrow(/Refusing/)
    expect(() => assertDemoDatabase(url("neondb"), "")).toThrow(/Refusing/)
  })
})
