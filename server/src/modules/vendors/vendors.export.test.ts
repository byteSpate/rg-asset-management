import { describe, expect, it } from "vitest"

import { vendorsTable } from "./vendors.export"

const v = (over: Partial<Parameters<typeof vendorsTable>[0][number]> = {}) => ({
  id: "1", code: "V-0001", name: "Star Tech", contactPerson: "Rafiq", email: "sales@star.test", phone: "01700", address: "Dhaka",
  tradeLicenseNo: "TL-1", binVat: "BIN-1", notes: null, isActive: true, ...over,
})

describe("vendor list download", () => {
  it("one row per vendor with every detail, and a readable status", () => {
    const t = vendorsTable([v(), v({ id: "2", code: "V-0002", name: "Ryans", isActive: false, phone: null })])
    expect(t.title).toBe("Vendors")
    expect(t.columns.map((c) => c.label)).toEqual(["Code", "Name", "Contact person", "Email", "Phone", "Address", "Trade licence", "BIN / VAT", "Status"])
    expect(t.rows).toHaveLength(2)
    expect(t.rows[0]).toMatchObject({ code: "V-0001", name: "Star Tech", status: "Active" })
    expect(t.rows[1]).toMatchObject({ name: "Ryans", phone: null, status: "Inactive" })
    expect(t.subtitle).toBe("2 vendors")
  })
})
