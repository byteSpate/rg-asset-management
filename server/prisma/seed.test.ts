import { describe, expect, it, vi } from "vitest"

vi.mock("../src/config/prisma", () => ({ default: {} }))

import { parseDepartments } from "./seed"

describe("parseDepartments", () => {
  it("splits CODE:Name pairs and upper-cases codes", () => {
    expect(parseDepartments(" it:Information Technology , hr:Human Resources")).toEqual([
      { code: "IT", name: "Information Technology" },
      { code: "HR", name: "Human Resources" },
    ])
  })
  it("rejects an entry without a name", () => {
    expect(() => parseDepartments("IT")).toThrow(/CODE:Name/)
  })
})
