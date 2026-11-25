import { afterAll, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"

afterAll(() => prisma.$disconnect())

/** Rows here may be removed or rewritten by design (sessions, counters, config, inbox). Everything else is history (D-18). */
const MAY_DELETE = new Set([
  "_prisma_migrations", "RefreshToken", "PasswordResetToken", "RateLimitBucket", "Setting", "IdCounter",
  "Notification", "UserPermission", "EmailDispatch", "Attachment", "AssetCategory", "Department", "User",
])

describe("never delete (D-18, 02 §Never-delete)", () => {
  it("every history table has a BEFORE DELETE trigger", async () => {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
    const guarded = await prisma.$queryRaw<{ table: string }[]>`
      SELECT c.relname AS "table" FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE NOT t.tgisinternal AND (t.tgtype & 8) = 8 AND (t.tgtype & 2) = 2`
    const have = new Set(guarded.map((g) => g.table))
    const missing = tables.map((t) => t.tablename).filter((t) => !MAY_DELETE.has(t) && !have.has(t)).sort()
    for (const known of ["AuditLog", "Requisition", "RequisitionStageEntry", "Asset", "AssetAssignment", "QcInspection"]) expect(have, known).toContain(known)
    expect(missing).toEqual([])
  })
})
