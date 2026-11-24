-- P2: vendors, attachments, quotations, purchase orders, PO lines and dispatches.

-- CreateEnum
CREATE TYPE "PoStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SENT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');
CREATE TYPE "PoDispatchKind" AS ENUM ('SEND', 'RESEND');

-- CreateTable
CREATE TABLE "Vendor" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactPerson" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "tradeLicenseNo" TEXT,
    "binVat" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "ownerType" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "format" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "unitPrice" DECIMAL(14,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "otherCharges" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalPrice" DECIMAL(14,2) NOT NULL,
    "deliveryDays" INTEGER,
    "warrantyMonths" INTEGER,
    "validUntil" TIMESTAMP(3),
    "notes" TEXT,
    "attachmentId" TEXT,
    "isSelected" BOOLEAN NOT NULL DEFAULT false,
    "selectionNote" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "poNo" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "status" "PoStatus" NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "otherCharges" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "deliveryAddress" TEXT NOT NULL,
    "terms" TEXT,
    "pdfTemplateVersion" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "sentTo" TEXT,
    "sendCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PoLine" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(14,2) NOT NULL,
    "lineTotal" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "PoLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PoDispatch" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "cc" TEXT[],
    "kind" "PoDispatchKind" NOT NULL,
    "status" TEXT NOT NULL,
    "emailDispatchId" TEXT,
    "sentBy" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,

    CONSTRAINT "PoDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_code_key" ON "Vendor"("code");
CREATE UNIQUE INDEX "Vendor_name_key" ON "Vendor"("name");
CREATE UNIQUE INDEX "Attachment_publicId_key" ON "Attachment"("publicId");
CREATE INDEX "Attachment_ownerType_ownerId_idx" ON "Attachment"("ownerType", "ownerId");
CREATE INDEX "Quotation_requisitionId_idx" ON "Quotation"("requisitionId");
CREATE UNIQUE INDEX "PurchaseOrder_poNo_key" ON "PurchaseOrder"("poNo");
CREATE INDEX "PurchaseOrder_status_idx" ON "PurchaseOrder"("status");
CREATE INDEX "PoLine_poId_idx" ON "PoLine"("poId");
CREATE INDEX "PoDispatch_poId_idx" ON "PoDispatch"("poId");

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PoLine" ADD CONSTRAINT "PoLine_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PoDispatch" ADD CONSTRAINT "PoDispatch_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prisma cannot model these partial indexes: strip any generated DROP for them.
CREATE UNIQUE INDEX "Quotation_one_selected" ON "Quotation"("requisitionId") WHERE "isSelected";
CREATE UNIQUE INDEX "PurchaseOrder_one_open" ON "PurchaseOrder"("requisitionId") WHERE "status" <> 'CANCELLED';

-- Never delete (D-18).
CREATE TRIGGER "Vendor_no_delete" BEFORE DELETE ON "Vendor" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "Quotation_no_delete" BEFORE DELETE ON "Quotation" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "PurchaseOrder_no_delete" BEFORE DELETE ON "PurchaseOrder" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "PoLine_no_delete" BEFORE DELETE ON "PoLine" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "PoDispatch_no_update_delete" BEFORE UPDATE OR DELETE ON "PoDispatch" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();

-- What was approved is what was sent: money, vendor and lines freeze once a PO leaves draft/approval.
CREATE OR REPLACE FUNCTION po_frozen() RETURNS trigger AS $$
BEGIN
  IF OLD."status" NOT IN ('DRAFT', 'PENDING_APPROVAL') AND (
       NEW."vendorId" IS DISTINCT FROM OLD."vendorId" OR NEW."quotationId" IS DISTINCT FROM OLD."quotationId"
    OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal" OR NEW."otherCharges" IS DISTINCT FROM OLD."otherCharges"
    OR NEW."total" IS DISTINCT FROM OLD."total" OR NEW."poNo" IS DISTINCT FROM OLD."poNo"
    OR NEW."requisitionId" IS DISTINCT FROM OLD."requisitionId" OR NEW."deliveryAddress" IS DISTINCT FROM OLD."deliveryAddress"
    OR NEW."terms" IS DISTINCT FROM OLD."terms") THEN
    RAISE EXCEPTION 'purchase order % is frozen after approval', OLD."poNo";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "PurchaseOrder_frozen" BEFORE UPDATE ON "PurchaseOrder" FOR EACH ROW EXECUTE FUNCTION po_frozen();

CREATE OR REPLACE FUNCTION po_line_frozen() RETURNS trigger AS $$
BEGIN
  IF (SELECT "status" FROM "PurchaseOrder" WHERE "id" = OLD."poId") <> 'DRAFT' THEN
    RAISE EXCEPTION 'purchase order lines are frozen after the draft';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "PoLine_frozen" BEFORE UPDATE ON "PoLine" FOR EACH ROW EXECUTE FUNCTION po_line_frozen();
