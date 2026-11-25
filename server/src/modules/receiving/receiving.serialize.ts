import type { PermissionKey } from "../../core/permissions"
import type { GoodsReceipt, ReceivedUnit } from "../../generated/prisma/client"

export interface UnitView {
  id: string
  serialNumber: string | null
  brand: string | null
  model: string | null
  status: ReceivedUnit["status"]
  assetId: string | null
  assetTag: string | null
}

export interface ReceiptView {
  id: string
  grnNo: string
  poId: string
  poNo: string
  requisitionId: string
  requisitionRef: string | null
  itemName: string
  receivedAt: string
  receivedByName: string
  invoiceNo: string | null
  invoiceDate: string | null
  hasInvoiceFile: boolean
  note: string | null
  units: UnitView[]
  /** price.view only (D-20) */
  invoiceTotal?: string | null
  /** vendor.view only */
  vendorName?: string
}

export type ReceiptForView = GoodsReceipt & {
  po: { poNo: string; requisitionId: string; vendorName: string | null; vendor: { name: string }; requisition: { refNo: string | null; category: { name: string } } }
  units: (ReceivedUnit & { asset: { id: string; assetTag: string } | null })[]
}

const ymd = (d: Date | null) => (d ? new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 10) : null)

export function serializeReceipt(g: ReceiptForView, receivedByName: string, perms: ReadonlySet<PermissionKey>): ReceiptView {
  const view: ReceiptView = {
    id: g.id, grnNo: g.grnNo, poId: g.poId, poNo: g.po.poNo, requisitionId: g.po.requisitionId, requisitionRef: g.po.requisition.refNo,
    itemName: g.po.requisition.category.name, receivedAt: g.receivedAt.toISOString(), receivedByName,
    invoiceNo: g.invoiceNo, invoiceDate: ymd(g.invoiceDate), hasInvoiceFile: !!g.invoiceAttachmentId, note: g.note,
    units: g.units
      .slice()
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .map((u) => ({ id: u.id, serialNumber: u.serialNumber, brand: u.brand, model: u.model, status: u.status, assetId: u.asset?.id ?? null, assetTag: u.asset?.assetTag ?? null })),
  }
  if (perms.has("price.view")) view.invoiceTotal = g.invoiceTotal ? g.invoiceTotal.toFixed(2) : null
  if (perms.has("vendor.view")) view.vendorName = g.po.vendorName ?? g.po.vendor.name
  return view
}
