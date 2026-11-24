-- P2 review: PO send as claim → send → record, and vendor details frozen at approval.
ALTER TABLE "PurchaseOrder" ADD COLUMN "sendClaimedAt" TIMESTAMP(3);
ALTER TABLE "PurchaseOrder" ADD COLUMN "vendorName" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "vendorEmail" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "vendorAddress" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "vendorContact" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "approvedByName" TEXT;

-- The snapshot freezes with the money. It is written in the same UPDATE that leaves
-- PENDING_APPROVAL, so OLD.status is still PENDING_APPROVAL at that moment.
CREATE OR REPLACE FUNCTION po_frozen() RETURNS trigger AS $$
BEGIN
  IF OLD."status" NOT IN ('DRAFT', 'PENDING_APPROVAL') AND (
       NEW."vendorId" IS DISTINCT FROM OLD."vendorId" OR NEW."quotationId" IS DISTINCT FROM OLD."quotationId"
    OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal" OR NEW."otherCharges" IS DISTINCT FROM OLD."otherCharges"
    OR NEW."total" IS DISTINCT FROM OLD."total" OR NEW."poNo" IS DISTINCT FROM OLD."poNo"
    OR NEW."requisitionId" IS DISTINCT FROM OLD."requisitionId" OR NEW."deliveryAddress" IS DISTINCT FROM OLD."deliveryAddress"
    OR NEW."terms" IS DISTINCT FROM OLD."terms"
    OR NEW."vendorName" IS DISTINCT FROM OLD."vendorName" OR NEW."vendorEmail" IS DISTINCT FROM OLD."vendorEmail"
    OR NEW."vendorAddress" IS DISTINCT FROM OLD."vendorAddress" OR NEW."vendorContact" IS DISTINCT FROM OLD."vendorContact"
    OR NEW."approvedByName" IS DISTINCT FROM OLD."approvedByName") THEN
    RAISE EXCEPTION 'purchase order % is frozen after approval', OLD."poNo";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
