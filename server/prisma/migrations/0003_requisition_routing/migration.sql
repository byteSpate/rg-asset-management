-- D-05: remember when a department check was routed to HR reviewers.
ALTER TABLE "Requisition" ADD COLUMN "deptReviewFallback" BOOLEAN NOT NULL DEFAULT false;
