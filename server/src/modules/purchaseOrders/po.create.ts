import { writeAudit } from "../../core/audit"
import { nextNumber } from "../../core/ids"
import { getSetting } from "../../core/settings.service"
import type { Prisma, PurchaseOrder, Quotation, Requisition } from "../../generated/prisma/client"

/**
 * The PO starts as a copy of the approved quotation (01-product-design §4 step 5).
 * Lines, prices and vendor are never edited afterwards; changing them means reopening quotations.
 */
export async function createPoFromQuotation(
  tx: Prisma.TransactionClient,
  req: Pick<Requisition, "id" | "categoryId" | "quantity" | "specification">,
  quote: Pick<Quotation, "id" | "vendorId" | "unitPrice" | "quantity" | "otherCharges" | "totalPrice">,
  actorId: string
): Promise<PurchaseOrder> {
  const category = await tx.assetCategory.findUniqueOrThrow({ where: { id: req.categoryId } })
  const poNo = await nextNumber(tx, "PO")
  const subtotal = quote.unitPrice.mul(quote.quantity)
  const po = await tx.purchaseOrder.create({
    data: {
      poNo,
      requisitionId: req.id,
      vendorId: quote.vendorId,
      quotationId: quote.id,
      status: "DRAFT",
      subtotal,
      otherCharges: quote.otherCharges,
      total: subtotal.add(quote.otherCharges),
      deliveryAddress: await getSetting("po.defaultDeliveryAddress", tx),
      createdBy: actorId,
      lines: {
        create: [{ categoryId: req.categoryId, description: `${category.name}: ${req.specification}`, quantity: quote.quantity, unitPrice: quote.unitPrice, lineTotal: subtotal }],
      },
    },
  })
  await writeAudit(tx, { entity: "PO", entityId: po.id, action: "CREATE", changedBy: actorId, after: { poNo, requisitionId: req.id } })
  return po
}
