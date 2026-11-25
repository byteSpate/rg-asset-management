import { describe, expect, it } from "vitest"

import type { PermissionKey } from "../../core/permissions"
import { Prisma } from "../../generated/prisma/client"
import { assetStatus, serializeAsset } from "./asset.serialize"

const base = {
  id: "a1", assetTag: "RG-AST-00001", categoryId: "c1", category: { id: "c1", name: "Laptop", code: "LAPTOP" }, name: "Laptop", brand: "Dell", model: "Latitude", serialNumber: "SN1",
  source: "QC_PASSED" as const, lifecycle: "ACTIVE" as const, location: null, reservedForRequisitionId: "r1", reservedFor: { id: "r1", refNo: "REQ-2026-0001" },
  receivedUnitId: "u1", vendorId: "v1", vendor: { id: "v1", name: "Star Tech" }, purchaseCost: new Prisma.Decimal(62500), purchaseDate: new Date("2026-11-25T00:00:00+06:00"),
  warrantyMonths: 12, warrantyStart: new Date("2026-11-25T00:00:00+06:00"), warrantyEnd: new Date("2027-11-25T00:00:00+06:00"),
  usefulLifeMonths: 36, usefulLifeConfirmedBy: null, usefulLifeConfirmedAt: null, createdAt: new Date(), updatedAt: new Date(),
  needsCheck: false, needsRecheck: false, retiredAt: null, retiredBy: null, retirementReason: null,
}
const perms = (...k: PermissionKey[]) => new Set<PermissionKey>(k)

describe("serializeAsset", () => {
  it("hides cost and vendor without price.view / vendor.view (QC)", () => {
    const v = serializeAsset(base, perms("qc.inspect", "asset.view_all"))
    expect(v).not.toHaveProperty("purchaseCost")
    expect(v).not.toHaveProperty("vendorName")
    expect(v).toMatchObject({ assetTag: "RG-AST-00001", warrantyEnd: "2027-11-25", status: "RESERVED", reservedForRef: "REQ-2026-0001", usefulLifeConfirmed: false })
  })
  it("shows them with the permissions", () => {
    const v = serializeAsset(base, perms("price.view", "vendor.view"))
    expect(v).toMatchObject({ purchaseCost: "62500.00", vendorName: "Star Tech" })
  })
  it("derives status: retired > reserved > in store", () => {
    expect(assetStatus({ lifecycle: "RETIRED", reservedForRequisitionId: "r" })).toBe("RETIRED")
    expect(assetStatus({ lifecycle: "ACTIVE", reservedForRequisitionId: null })).toBe("IN_STORE")
  })
})
