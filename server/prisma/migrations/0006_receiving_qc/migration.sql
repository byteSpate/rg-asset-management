-- P3: receiving (GRN, units, OCR record) and QC; Asset gains its purchase facts.
CREATE TYPE "UnitStatus" AS ENUM ('AWAITING_QC', 'PASSED', 'FAILED_RETURNED');
CREATE TYPE "QcResult" AS ENUM ('PASS', 'FAIL');

ALTER TABLE "Asset" ADD COLUMN "receivedUnitId" TEXT,
  ADD COLUMN "vendorId" TEXT,
  ADD COLUMN "purchaseCost" DECIMAL(14,2),
  ADD COLUMN "purchaseDate" TIMESTAMP(3),
  ADD COLUMN "warrantyMonths" INTEGER,
  ADD COLUMN "warrantyStart" TIMESTAMP(3),
  ADD COLUMN "warrantyEnd" TIMESTAMP(3),
  ADD COLUMN "usefulLifeMonths" INTEGER,
  ADD COLUMN "usefulLifeConfirmedBy" TEXT,
  ADD COLUMN "usefulLifeConfirmedAt" TIMESTAMP(3);

CREATE TABLE "OcrResult" (
  "id" TEXT NOT NULL,
  "attachmentId" TEXT,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "raw" JSONB NOT NULL,
  "extracted" JSONB NOT NULL,
  "durationMs" INTEGER,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OcrResult_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GoodsReceipt" (
  "id" TEXT NOT NULL,
  "grnNo" TEXT NOT NULL,
  "poId" TEXT NOT NULL,
  "receivedBy" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "invoiceNo" TEXT,
  "invoiceDate" TIMESTAMP(3),
  "invoiceTotal" DECIMAL(14,2),
  "invoiceAttachmentId" TEXT,
  "ocrResultId" TEXT,
  "note" TEXT,
  CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReceivedUnit" (
  "id" TEXT NOT NULL,
  "receiptId" TEXT NOT NULL,
  "poLineId" TEXT NOT NULL,
  "serialNumber" TEXT,
  "serialKey" TEXT,
  "brand" TEXT,
  "model" TEXT,
  "status" "UnitStatus" NOT NULL DEFAULT 'AWAITING_QC',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReceivedUnit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QcInspection" (
  "id" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "inspectorId" TEXT NOT NULL,
  "inspectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "checklist" JSONB NOT NULL,
  "result" "QcResult" NOT NULL,
  "note" TEXT,
  CONSTRAINT "QcInspection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Asset_receivedUnitId_key" ON "Asset"("receivedUnitId");
CREATE UNIQUE INDEX "GoodsReceipt_grnNo_key" ON "GoodsReceipt"("grnNo");
CREATE UNIQUE INDEX "GoodsReceipt_ocrResultId_key" ON "GoodsReceipt"("ocrResultId");
CREATE INDEX "GoodsReceipt_poId_idx" ON "GoodsReceipt"("poId");
CREATE INDEX "ReceivedUnit_status_idx" ON "ReceivedUnit"("status");
CREATE INDEX "QcInspection_unitId_idx" ON "QcInspection"("unitId");
-- A serial is unique among units still in play; a returned unit's serial may come back.
CREATE UNIQUE INDEX "ReceivedUnit_serial_live" ON "ReceivedUnit"("serialKey") WHERE "status" <> 'FAILED_RETURNED';

ALTER TABLE "Asset" ADD CONSTRAINT "Asset_receivedUnitId_fkey" FOREIGN KEY ("receivedUnitId") REFERENCES "ReceivedUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_ocrResultId_fkey" FOREIGN KEY ("ocrResultId") REFERENCES "OcrResult"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ReceivedUnit" ADD CONSTRAINT "ReceivedUnit_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReceivedUnit" ADD CONSTRAINT "ReceivedUnit_poLineId_fkey" FOREIGN KEY ("poLineId") REFERENCES "PoLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QcInspection" ADD CONSTRAINT "QcInspection_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ReceivedUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Never delete (D-18); a QC inspection is never edited.
CREATE TRIGGER "GoodsReceipt_no_delete" BEFORE DELETE ON "GoodsReceipt" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "OcrResult_no_delete" BEFORE DELETE ON "OcrResult" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "ReceivedUnit_no_delete" BEFORE DELETE ON "ReceivedUnit" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "QcInspection_no_update_delete" BEFORE UPDATE OR DELETE ON "QcInspection" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();

-- A unit's QC outcome is final: status moves only out of AWAITING_QC.
CREATE OR REPLACE FUNCTION unit_status_final() RETURNS trigger AS $$
BEGIN
  IF OLD."status" <> 'AWAITING_QC' AND NEW."status" IS DISTINCT FROM OLD."status" THEN
    RAISE EXCEPTION 'received unit % already has a QC outcome', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ReceivedUnit_status_final" BEFORE UPDATE ON "ReceivedUnit" FOR EACH ROW EXECUTE FUNCTION unit_status_final();
