import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { createVendor, listVendors, updateVendor } from "./vendors.service"
import { createVendorSchema, updateVendorSchema } from "./vendors.validators"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const star = { name: "Star Tech", email: "sales@star.test", contactPerson: "Rafiq" }

describe("vendors", () => {
  it("numbers vendors V-0001, V-0002", async () => {
    expect((await createVendor(star, "itm")).code).toBe("V-0001")
    expect((await createVendor({ name: "Ryans", email: "b2b@ryans.test" }, "itm")).code).toBe("V-0002")
  })

  it("a duplicate name (any case) is 409 on name", async () => {
    await createVendor(star, "itm")
    await expect(createVendor({ name: "star tech", email: "x@y.test" }, "itm")).rejects.toMatchObject({ statusCode: 409, details: { field: "name" } })
  })

  it("needs a real email; a patch does not invent fields", () => {
    expect(createVendorSchema.safeParse({ name: "A", email: "not-an-email" }).success).toBe(false)
    expect(updateVendorSchema.parse({ isActive: false })).toEqual({ isActive: false })
  })

  it("a deactivated vendor is hidden unless all is asked for; search matches name, code or email", async () => {
    const v = await createVendor(star, "itm")
    await createVendor({ name: "Ryans", email: "b2b@ryans.test" }, "itm")
    expect((await listVendors({ all: false, q: "ryans" })).map((x) => x.name)).toEqual(["Ryans"])
    expect((await listVendors({ all: false, q: "V-0001" })).map((x) => x.name)).toEqual(["Star Tech"])
    await updateVendor(v.id, { isActive: false }, "itm")
    expect((await listVendors({ all: false })).map((x) => x.name)).toEqual(["Ryans"])
    expect(await listVendors({ all: true })).toHaveLength(2)
  })
})
