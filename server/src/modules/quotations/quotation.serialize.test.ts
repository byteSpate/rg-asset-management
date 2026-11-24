import { describe, expect, it } from "vitest"

import { Prisma } from "../../generated/prisma/client"
import type { PermissionKey } from "../../core/permissions"
import { cheapestId, serializeQuotation } from "./quotation.serialize"

const D = (n: number) => new Prisma.Decimal(n)
const q = (id: string, total: number, createdAt = "2026-11-24T04:00:00Z") => ({
  id, requisitionId: "r1", vendorId: "v1", vendor: { id: "v1", code: "V-0001", name: "Star Tech" },
  unitPrice: D(total), quantity: 1, otherCharges: D(0), totalPrice: D(total), deliveryDays: 7, warrantyMonths: 12,
  validUntil: null, notes: null, attachmentId: null, isSelected: false, selectionNote: null, createdBy: "p", createdAt: new Date(createdAt),
})
const perms = (...k: PermissionKey[]) => new Set<PermissionKey>(k)

describe("serializeQuotation (D-20)", () => {
  it("Procurement and Management see prices and the vendor", () => {
    const v = serializeQuotation(q("a", 125000), perms("price.view", "vendor.view"))
    expect(v).toMatchObject({ unitPrice: "125000.00", totalPrice: "125000.00", vendor: { name: "Star Tech" } })
  })
  it.each([["an Employee", perms()], ["QC", perms("qc.inspect")]])("%s gets no amounts and no vendor", (_, p) => {
    const v = serializeQuotation(q("a", 125000), p)
    expect(v).not.toHaveProperty("unitPrice")
    expect(v).not.toHaveProperty("totalPrice")
    expect(v).not.toHaveProperty("otherCharges")
    expect(v).not.toHaveProperty("vendor")
    expect(JSON.stringify(v)).not.toContain("Star Tech")
  })
})

describe("cheapestId", () => {
  it("picks the lowest total; on a tie, the earlier one", () => {
    expect(cheapestId([q("a", 300), q("b", 200), q("c", 250)])).toBe("b")
    expect(cheapestId([q("late", 200, "2026-11-24T06:00:00Z"), q("early", 200, "2026-11-24T05:00:00Z")])).toBe("early")
    expect(cheapestId([])).toBeNull()
  })
})

describe("validators (Important 7)", () => {
  it("prices take at most 2 decimals and fit Decimal(14,2)", async () => {
    const { createQuotationSchema } = await import("./quotation.validators")
    const base = { vendorId: "v", quantity: 3, otherCharges: 0 }
    expect(createQuotationSchema.safeParse({ ...base, unitPrice: 100.005 }).success).toBe(false)
    expect(createQuotationSchema.safeParse({ ...base, unitPrice: 1e11 }).success).toBe(false)
    expect(createQuotationSchema.safeParse({ ...base, unitPrice: 100.5 }).success).toBe(true)
  })
})
