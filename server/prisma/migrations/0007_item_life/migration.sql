-- P4: custody (assignments), corrections (D-28), reminder de-duplication; Asset item-life flags.
CREATE TYPE "AssetCondition" AS ENUM ('NEW', 'GOOD', 'FAIR', 'DAMAGED', 'UNKNOWN');
CREATE TYPE "ReturnReason" AS ENUM ('RETURNED', 'REASSIGNED', 'LEFT_COMPANY', 'CORRECTION');

ALTER TABLE "Asset" ADD COLUMN "needsCheck" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "needsRecheck" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "retiredAt" TIMESTAMP(3),
  ADD COLUMN "retiredBy" TEXT,
  ADD COLUMN "retirementReason" TEXT;

CREATE TABLE "AssetAssignment" (
  "id" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "requisitionId" TEXT,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "assignedBy" TEXT NOT NULL,
  "conditionOut" "AssetCondition" NOT NULL,
  "issueNote" TEXT,
  "acknowledgedAt" TIMESTAMP(3),
  "returnedAt" TIMESTAMP(3),
  "returnedTo" TEXT,
  "conditionIn" "AssetCondition",
  "returnNote" TEXT,
  "returnReason" "ReturnReason",
  CONSTRAINT "AssetAssignment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AssetAssignment_assetId_assignedAt_idx" ON "AssetAssignment"("assetId", "assignedAt");
CREATE INDEX "AssetAssignment_userId_returnedAt_idx" ON "AssetAssignment"("userId", "returnedAt");
CREATE UNIQUE INDEX "AssetAssignment_one_open" ON "AssetAssignment"("assetId") WHERE "returnedAt" IS NULL;
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Correction" (
  "id" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "oldValue" JSONB NOT NULL,
  "newValue" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Correction_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Correction_entityType_entityId_idx" ON "Correction"("entityType", "entityId");

CREATE TABLE "ReminderLog" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "dueKey" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReminderLog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReminderLog_kind_entityId_dueKey_key" ON "ReminderLog"("kind", "entityId", "dueKey");

-- Never delete; corrections never change; a closed assignment never changes.
CREATE TRIGGER "AssetAssignment_no_delete" BEFORE DELETE ON "AssetAssignment" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "Correction_no_update_delete" BEFORE UPDATE OR DELETE ON "Correction" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "ReminderLog_no_delete" BEFORE DELETE ON "ReminderLog" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();

CREATE OR REPLACE FUNCTION assignment_closed_final() RETURNS trigger AS $$
BEGIN
  IF OLD."returnedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'assignment % is closed and cannot change', OLD."id";
  END IF;
  IF NEW."assetId" IS DISTINCT FROM OLD."assetId" OR NEW."userId" IS DISTINCT FROM OLD."userId"
     OR NEW."assignedAt" IS DISTINCT FROM OLD."assignedAt" OR NEW."assignedBy" IS DISTINCT FROM OLD."assignedBy"
     OR NEW."conditionOut" IS DISTINCT FROM OLD."conditionOut" THEN
    RAISE EXCEPTION 'assignment % handover facts cannot change', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "AssetAssignment_closed_final" BEFORE UPDATE ON "AssetAssignment" FOR EACH ROW EXECUTE FUNCTION assignment_closed_final();

-- Retirement is irreversible.
CREATE OR REPLACE FUNCTION asset_retired_final() RETURNS trigger AS $$
BEGIN
  IF OLD."lifecycle" = 'RETIRED' AND NEW."lifecycle" IS DISTINCT FROM OLD."lifecycle" THEN
    RAISE EXCEPTION 'asset % is retired', OLD."assetTag";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "Asset_retired_final" BEFORE UPDATE ON "Asset" FOR EACH ROW EXECUTE FUNCTION asset_retired_final();
