import { dhakaDateKey } from "../../core/clock"
import type { PermissionKey } from "../../core/permissions"
import type { Prisma, Quotation, Vendor } from "../../generated/prisma/client"

export type QuotationWithVendor = Quotation & { vendor: Pick<Vendor, "id" | "code" | "name"> }

/** Money and vendor fields exist only for people who may see them (D-20): absent, not hidden. */
export interface QuotationView {
  id: string
  requisitionId: string
  quantity: number
  deliveryDays: number | null
  warrantyMonths: number | null
  validUntil: string | null
  notes: string | null
  hasFile: boolean
  isSelected: boolean
  selectionNote: string | null
  createdAt: string
  unitPrice?: string
  otherCharges?: string
  totalPrice?: string
  vendor?: { id: string; code: string; name: string }
}

const money = (d: Prisma.Decimal) => d.toFixed(2)

export function serializeQuotation(q: QuotationWithVendor, perms: ReadonlySet<PermissionKey>): QuotationView {
  const v: QuotationView = {
    id: q.id,
    requisitionId: q.requisitionId,
    quantity: q.quantity,
    deliveryDays: q.deliveryDays,
    warrantyMonths: q.warrantyMonths,
    validUntil: q.validUntil ? dhakaDateKey(q.validUntil) : null,
    // Free text often names vendors and prices, so it follows price.view (P2 review).
    notes: perms.has("price.view") ? q.notes : null,
    hasFile: !!q.attachmentId,
    isSelected: q.isSelected,
    selectionNote: perms.has("price.view") ? q.selectionNote : null,
    createdAt: q.createdAt.toISOString(),
  }
  if (perms.has("price.view")) {
    v.unitPrice = money(q.unitPrice)
    v.otherCharges = money(q.otherCharges)
    v.totalPrice = money(q.totalPrice)
  }
  if (perms.has("vendor.view")) v.vendor = { id: q.vendor.id, code: q.vendor.code, name: q.vendor.name }
  return v
}

/** The lowest total; on a tie, the one recorded first. */
export function cheapestId(quotes: Pick<Quotation, "id" | "totalPrice" | "createdAt">[]): string | null {
  let best: (typeof quotes)[number] | null = null
  for (const q of quotes) {
    if (!best) best = q
    else {
      const c = q.totalPrice.comparedTo(best.totalPrice)
      if (c < 0 || (c === 0 && q.createdAt < best.createdAt)) best = q
    }
  }
  return best?.id ?? null
}
