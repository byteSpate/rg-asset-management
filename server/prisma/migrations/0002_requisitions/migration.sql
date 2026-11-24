-- P1: categories, requisitions with their stage history, minimal assets.
-- Hand-written to match `prisma migrate diff` output (the diff command is
-- blocked in this environment), plus the never-delete guarantees (D-18).

-- CreateEnum
CREATE TYPE "AssetClassification" AS ENUM ('IT', 'NON_IT');
CREATE TYPE "Urgency" AS ENUM ('NORMAL', 'URGENT');
CREATE TYPE "Fulfilment" AS ENUM ('FROM_STORE', 'PURCHASE');
CREATE TYPE "RequisitionStage" AS ENUM ('DRAFT', 'DEPT_REVIEW', 'IT_DECISION', 'QUOTATION', 'QUOTE_APPROVAL', 'PO_DRAFT', 'PO_APPROVAL', 'AWAITING_DELIVERY', 'QC', 'AWAITING_HANDOVER', 'CLOSED', 'REJECTED', 'CANCELLED');
CREATE TYPE "StageExit" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'SENT_BACK', 'CANCELLED', 'ADVANCED');
CREATE TYPE "AssetSource" AS ENUM ('QC_PASSED', 'GO_LIVE_IMPORT');
CREATE TYPE "AssetLifecycle" AS ENUM ('ACTIVE', 'RETIRED');

-- CreateTable
CREATE TABLE "AssetCategory" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "classification" "AssetClassification" NOT NULL,
    "requiresSerial" BOOLEAN NOT NULL DEFAULT true,
    "defaultUsefulLifeMonths" INTEGER,
    "defaultWarrantyMonths" INTEGER,
    "qcChecklist" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Requisition" (
    "id" TEXT NOT NULL,
    "refNo" TEXT,
    "requesterId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "specification" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "urgency" "Urgency" NOT NULL DEFAULT 'NORMAL',
    "neededBy" TIMESTAMP(3),
    "replacesAssetTag" TEXT,
    "stage" "RequisitionStage" NOT NULL,
    "fulfilment" "Fulfilment",
    "letterVersion" INTEGER NOT NULL DEFAULT 1,
    "rejectionReason" TEXT,
    "submittedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Requisition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequisitionStageEntry" (
    "id" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "stage" "RequisitionStage" NOT NULL,
    "holderRole" "Role" NOT NULL,
    "holderUserId" TEXT,
    "enteredAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3),
    "exitAction" "StageExit",
    "actorId" TEXT,
    "note" TEXT,

    CONSTRAINT "RequisitionStageEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "assetTag" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "source" "AssetSource" NOT NULL,
    "lifecycle" "AssetLifecycle" NOT NULL DEFAULT 'ACTIVE',
    "location" TEXT,
    "reservedForRequisitionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetCategory_code_key" ON "AssetCategory"("code");
CREATE UNIQUE INDEX "AssetCategory_name_key" ON "AssetCategory"("name");
CREATE UNIQUE INDEX "Requisition_refNo_key" ON "Requisition"("refNo");
CREATE INDEX "Requisition_requesterId_idx" ON "Requisition"("requesterId");
CREATE INDEX "Requisition_stage_departmentId_idx" ON "Requisition"("stage", "departmentId");
CREATE INDEX "RequisitionStageEntry_requisitionId_enteredAt_idx" ON "RequisitionStageEntry"("requisitionId", "enteredAt");
CREATE INDEX "RequisitionStageEntry_leftAt_stage_idx" ON "RequisitionStageEntry"("leftAt", "stage");
CREATE UNIQUE INDEX "Asset_assetTag_key" ON "Asset"("assetTag");
CREATE UNIQUE INDEX "Asset_serialNumber_key" ON "Asset"("serialNumber");
CREATE INDEX "Asset_categoryId_lifecycle_reservedForRequisitionId_idx" ON "Asset"("categoryId", "lifecycle", "reservedForRequisitionId");

-- AddForeignKey
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Requisition" ADD CONSTRAINT "Requisition_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "AssetCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RequisitionStageEntry" ADD CONSTRAINT "RequisitionStageEntry_requisitionId_fkey" FOREIGN KEY ("requisitionId") REFERENCES "Requisition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "AssetCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_reservedForRequisitionId_fkey" FOREIGN KEY ("reservedForRequisitionId") REFERENCES "Requisition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One open stage entry per requisition (02-architecture §3).
CREATE UNIQUE INDEX "RequisitionStageEntry_one_open" ON "RequisitionStageEntry"("requisitionId") WHERE "leftAt" IS NULL;

-- Never delete (D-18).
CREATE TRIGGER "Requisition_no_delete" BEFORE DELETE ON "Requisition"
  FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "RequisitionStageEntry_no_delete" BEFORE DELETE ON "RequisitionStageEntry"
  FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "Asset_no_delete" BEFORE DELETE ON "Asset"
  FOR EACH ROW EXECUTE FUNCTION forbid_history_change();

-- A closed stage entry is history: it can never change.
CREATE OR REPLACE FUNCTION forbid_closed_stage_change() RETURNS trigger AS $$
BEGIN
  IF OLD."leftAt" IS NOT NULL THEN
    RAISE EXCEPTION 'history rows in % cannot be updated once closed', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RequisitionStageEntry_closed_no_update" BEFORE UPDATE ON "RequisitionStageEntry"
  FOR EACH ROW EXECUTE FUNCTION forbid_closed_stage_change();
