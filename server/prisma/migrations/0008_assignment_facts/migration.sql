-- P6: the handover note and the requisition it fulfilled are facts of the handover too.
CREATE OR REPLACE FUNCTION assignment_closed_final() RETURNS trigger AS $$
BEGIN
  IF OLD."returnedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'assignment % is closed and cannot change', OLD."id";
  END IF;
  IF NEW."assetId" IS DISTINCT FROM OLD."assetId" OR NEW."userId" IS DISTINCT FROM OLD."userId"
     OR NEW."assignedAt" IS DISTINCT FROM OLD."assignedAt" OR NEW."assignedBy" IS DISTINCT FROM OLD."assignedBy"
     OR NEW."conditionOut" IS DISTINCT FROM OLD."conditionOut" OR NEW."issueNote" IS DISTINCT FROM OLD."issueNote"
     OR NEW."requisitionId" IS DISTINCT FROM OLD."requisitionId" THEN
    RAISE EXCEPTION 'assignment % handover facts cannot change', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
