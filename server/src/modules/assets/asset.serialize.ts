import type { PermissionKey } from "../../core/permissions"
import type { Asset } from "../../generated/prisma/client"

export type AssetStatus = "RETIRED" | "IN_USE" | "RESERVED" | "IN_STORE"

/** Derived, never stored (02 §3): RETIRED > IN_USE > RESERVED > IN_STORE. */
export function assetStatus(a: Pick<Asset, "lifecycle" | "reservedForRequisitionId">, inUse = false): AssetStatus {
  if (a.lifecycle === "RETIRED") return "RETIRED"
  if (inUse) return "IN_USE"
  if (a.reservedForRequisitionId) return "RESERVED"
  return "IN_STORE"
}

export interface AssetView {
  id: string
  assetTag: string
  categoryId: string
  categoryName: string
  name: string
  brand: string | null
  model: string | null
  serialNumber: string | null
  source: Asset["source"]
  status: AssetStatus
  location: string | null
  purchaseDate: string | null
  warrantyMonths: number | null
  warrantyStart: string | null
  warrantyEnd: string | null
  usefulLifeMonths: number | null
  usefulLifeConfirmed: boolean
  reservedForId: string | null
  reservedForRef: string | null
  createdAt: string
  needsCheck: boolean
  needsRecheck: boolean
  retiredAt: string | null
  retirementReason: string | null
  /** The current holder, when someone has it. */
  holder: { id: string; fullName: string; idCode: string } | null
  /** The open handover: its id (to acknowledge) and whether the holder confirmed it. */
  assignment: { id: string; assignedAt: string; acknowledgedAt: string | null; conditionOut: string } | null
  /** price.view only (D-20) */
  purchaseCost?: string | null
  /** vendor.view only */
  vendorName?: string | null
}

export type AssetForView = Asset & {
  category: { id: string; name: string; code: string }
  vendor?: { id: string; name: string } | null
  reservedFor?: { id: string; refNo: string | null } | null
}

const ymd = (d: Date | null) => (d ? new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 10) : null)

export interface OpenAssignment {
  id: string
  assignedAt: Date
  acknowledgedAt: Date | null
  conditionOut: string
  user: { id: string; fullName: string; idCode: string }
}

export function serializeAsset(a: AssetForView, perms: ReadonlySet<PermissionKey>, opts: { inUse?: boolean; open?: OpenAssignment | null } = {}): AssetView {
  const open = opts.open ?? null
  const v: AssetView = {
    id: a.id, assetTag: a.assetTag, categoryId: a.categoryId, categoryName: a.category.name, name: a.name, brand: a.brand, model: a.model,
    serialNumber: a.serialNumber, source: a.source, status: assetStatus(a, opts.inUse ?? !!open), location: a.location,
    purchaseDate: ymd(a.purchaseDate), warrantyMonths: a.warrantyMonths, warrantyStart: ymd(a.warrantyStart), warrantyEnd: ymd(a.warrantyEnd),
    usefulLifeMonths: a.usefulLifeMonths, usefulLifeConfirmed: !!a.usefulLifeConfirmedAt,
    reservedForId: a.reservedForRequisitionId, reservedForRef: a.reservedFor?.refNo ?? null, createdAt: a.createdAt.toISOString(),
    needsCheck: a.needsCheck, needsRecheck: a.needsRecheck, retiredAt: a.retiredAt?.toISOString() ?? null, retirementReason: a.retirementReason,
    holder: open ? { id: open.user.id, fullName: open.user.fullName, idCode: open.user.idCode } : null,
    assignment: open ? { id: open.id, assignedAt: open.assignedAt.toISOString(), acknowledgedAt: open.acknowledgedAt?.toISOString() ?? null, conditionOut: open.conditionOut } : null,
  }
  if (perms.has("price.view")) v.purchaseCost = a.purchaseCost ? a.purchaseCost.toFixed(2) : null
  if (perms.has("vendor.view")) v.vendorName = a.vendor?.name ?? null
  return v
}
