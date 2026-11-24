import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { createCategory, ensureDefaultCategories, listCategories, updateCategory } from "./categories.service"
import { createCategorySchema } from "./categories.validators"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const laptop = { code: "laptop", name: "Laptop", classification: "IT" as const, requiresSerial: true, qcChecklist: ["Powers on"] }

describe("categories", () => {
  it("creates with an upper-cased code; a duplicate name is 409 on name", async () => {
    const c = await createCategory(laptop, "admin")
    expect(c.code).toBe("LAPTOP")
    expect(c.qcChecklist).toEqual(["Powers on"])
    await expect(createCategory({ ...laptop, code: "NB", name: "laptop" }, "admin")).rejects.toMatchObject({ statusCode: 409, details: { field: "name" } })
  })

  it("hides a deactivated category unless all is asked for", async () => {
    const c = await createCategory(laptop, "admin")
    await updateCategory(c.id, { isActive: false }, "admin")
    expect(await listCategories({ all: false })).toHaveLength(0)
    expect(await listCategories({ all: true })).toHaveLength(1)
  })

  it("needs 1 to 10 non-empty checklist lines", () => {
    expect(createCategorySchema.safeParse({ ...laptop, qcChecklist: [] }).success).toBe(false)
    expect(createCategorySchema.safeParse({ ...laptop, qcChecklist: ["  "] }).success).toBe(false)
    expect(createCategorySchema.safeParse({ ...laptop, qcChecklist: Array(11).fill("x") }).success).toBe(false)
    expect(createCategorySchema.safeParse(laptop).success).toBe(true)
  })

  it("seeds the six default categories once, without duplicates", async () => {
    await ensureDefaultCategories()
    await ensureDefaultCategories()
    const all = await listCategories({ all: true })
    expect(all.map((c) => c.code).sort()).toEqual(["CHAIR", "DESK", "DESKTOP", "LAPTOP", "MONITOR", "PRINTER"])
    expect(all.find((c) => c.code === "CHAIR")).toMatchObject({ classification: "NON_IT", requiresSerial: false })
  })
})

describe("patch schema (review Important 2)", () => {
  it("a patch with only isActive does not reset requiresSerial", async () => {
    const { updateCategorySchema } = await import("./categories.validators")
    expect(updateCategorySchema.parse({ isActive: false })).toEqual({ isActive: false })
  })
})
