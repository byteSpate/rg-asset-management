/**
 * The shared change log.
 *
 * Polymorphic `entity` + `entityId` rather than one typed audit table per
 * module, because the read pattern is always "what happened to this thing"
 * or "what happened this month", and neither wants a join.
 *
 * Called inside the same transaction as the change it records — a write that
 * succeeds without its audit row is a bug, as in HRMS.
 *
 * Distinct from the event log: this is one row per *record*, `emitEvent` is
 * one row per *user action*.
 */

import type { Prisma } from "../generated/prisma/client"

export type AuditEntity = "USER" | "DEPARTMENT" | "USER_PERMISSION" | "SETTING" | "CATEGORY" | "REQUISITION" | "ASSET" | "VENDOR" | "QUOTATION" | "PO" | "RECEIPT" | "QC"

export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DEACTIVATE"
  | "REACTIVATE"
  | "GRANT"
  | "REVOKE"
  | "CLEAR"
  | "IMPORT"
  | "SUBMIT"
  | "APPROVE"
  | "REJECT"
  | "CANCEL"
  | "RESERVE"
  | "RELEASE"
  | "SELECT"
  | "SEND"
  | "RESEND"
  | "RECEIVE"
  | "INSPECT"
  | "ADVANCE"
  | "HANDOVER"
  | "ACKNOWLEDGE"
  | "RETURN"
  | "ASSIGN"
  | "CORRECT"
  | "RETIRE"
  | "RECHECK"
  | "CHECK"

export interface AuditEntry {
  entity: AuditEntity
  entityId: string
  action: AuditAction
  changedBy?: string | null
  /** Only the fields that changed, not whole snapshots. */
  before?: Prisma.InputJsonValue
  after?: Prisma.InputJsonValue
  note?: string | null
}

export function writeAudit(tx: Prisma.TransactionClient, entry: AuditEntry) {
  return tx.auditLog.create({
    data: {
      entity: entry.entity,
      entityId: entry.entityId,
      action: entry.action,
      changedBy: entry.changedBy ?? null,
      before: entry.before,
      after: entry.after,
      note: entry.note ?? null,
    },
  })
}

export function listAudits(
  entity: AuditEntity,
  entityId: string,
  tx: Prisma.TransactionClient
) {
  return tx.auditLog.findMany({
    where: { entity, entityId },
    orderBy: { changedAt: "asc" },
  })
}
