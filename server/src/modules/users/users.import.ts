import prisma from "../../config/prisma"
import { writeAudit } from "../../core/audit"
import { cellText } from "../../core/import/import.cells"
import { runCommit, runPreview, type ImportSpec } from "../../core/import/import.run"
import type { ColumnSpec, ImportPreview, ParsedRow, RowIssue } from "../../core/import/import.types"
import { Role } from "../../generated/prisma/enums"
import { generateTemporaryPassword, hashPassword } from "../auth/auth.utils"
import { nextFreeUserCode, normaliseEmail, normaliseIdCode, sendInvite } from "./users.service"

/** Labels people actually type, mapped to roles. Enum names are accepted too. */
export const ROLE_LABELS: Record<string, Role> = {
  employee: "EMPLOYEE",
  "hr / department user": "DEPT_REVIEWER",
  "department user": "DEPT_REVIEWER",
  "dept reviewer": "DEPT_REVIEWER",
  "it manager": "IT_MANAGER",
  "it officer": "IT_OFFICER",
  "procurement officer": "PROCUREMENT",
  procurement: "PROCUREMENT",
  "store officer": "STORE",
  "store / inventory officer": "STORE",
  store: "STORE",
  "qc/qa officer": "QC",
  "qc officer": "QC",
  qc: "QC",
  finance: "FINANCE",
  management: "MANAGEMENT",
  "system administrator": "SYS_ADMIN",
}

export function parseRole(raw: string): Role | null {
  const t = raw.trim()
  if ((Object.values(Role) as string[]).includes(t.toUpperCase())) return t.toUpperCase() as Role
  return ROLE_LABELS[t.toLowerCase()] ?? null
}

export const USER_IMPORT_COLUMNS: ColumnSpec[] = [
  { header: "ID Code", required: false, description: "Rising's staff ID. Leave blank to generate one.", example: "RG-1042", maxLength: 24 },
  { header: "Full name", required: true, example: "Karim Hossain", maxLength: 120 },
  { header: "Email", required: true, type: "email", example: "karim@risinggroup.com" },
  { header: "Role", required: true, type: "choice", allowed: ["Employee", "HR / Department user", "IT Manager", "IT Officer", "Procurement Officer", "Store Officer", "QC Officer", "Finance", "Management", "System Administrator"], example: "Employee" },
  { header: "Department", required: true, description: "An existing department's code or name.", example: "IT" },
  { header: "Phone", required: false, example: "01700000000", maxLength: 30 },
  { header: "Designation", required: false, example: "Senior Officer", maxLength: 80 },
]

export function userImportSamples(): Record<string, string>[] {
  return [{ "ID Code": "RG-1042", "Full name": "Karim Hossain", Email: "karim@risinggroup.com", Role: "Employee", Department: "IT", Phone: "", Designation: "Officer" }]
}

export interface UserImportRow {
  rowNumber: number
  idCode: string | null
  fullName: string
  email: string
  role: Role
  department: string
  departmentId: string | null
  phone: string | null
  designation: string | null
}

const spec: ImportSpec<UserImportRow> = {
  columns: USER_IMPORT_COLUMNS,
  validateRow(row: ParsedRow) {
    const v = row.values
    const issues: RowIssue[] = []
    const fullName = cellText(v, "Full name")
    const email = normaliseEmail(cellText(v, "Email"))
    const roleText = cellText(v, "Role")
    const department = cellText(v, "Department")
    const idRaw = cellText(v, "ID Code")
    if (!fullName) issues.push({ rowNumber: row.rowNumber, column: "Full name", message: "Full name is required" })
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) issues.push({ rowNumber: row.rowNumber, column: "Email", message: "Enter a valid email address" })
    const role = parseRole(roleText)
    if (!role) issues.push({ rowNumber: row.rowNumber, column: "Role", message: `"${roleText}" isn't a role this system knows` })
    if (!department) issues.push({ rowNumber: row.rowNumber, column: "Department", message: "Department is required" })
    if (idRaw && !/^[A-Za-z0-9-]{1,24}$/.test(idRaw.trim())) issues.push({ rowNumber: row.rowNumber, column: "ID Code", message: "Use letters, digits or dashes (max 24)" })
    if (issues.length > 0) return { ok: false, issues }
    return {
      ok: true,
      value: {
        rowNumber: row.rowNumber,
        idCode: idRaw ? normaliseIdCode(idRaw) : null,
        fullName,
        email,
        role: role!,
        department,
        departmentId: null,
        phone: cellText(v, "Phone") || null,
        designation: cellText(v, "Designation") || null,
      },
    }
  },
  /** In-file duplicates (both rows), database clashes, and department lookup. Never creates a department. */
  async validateAll(rows) {
    const issues: RowIssue[] = []
    for (const [field, column] of [["email", "Email"], ["idCode", "ID Code"]] as const) {
      const seen = new Map<string, number[]>()
      for (const r of rows) {
        const val = r[field]
        if (val) seen.set(val, [...(seen.get(val) ?? []), r.rowNumber])
      }
      for (const [val, nums] of seen) {
        if (nums.length > 1) for (const n of nums) issues.push({ rowNumber: n, column, message: `${val} appears more than once in this file` })
      }
    }
    const emails = rows.map((r) => r.email)
    const codes = rows.map((r) => r.idCode).filter((c): c is string => !!c)
    const taken = await prisma.user.findMany({ where: { OR: [{ email: { in: emails } }, { idCode: { in: codes } }] }, select: { email: true, idCode: true } })
    const takenEmails = new Set(taken.map((t) => t.email))
    const takenCodes = new Set(taken.map((t) => t.idCode))
    const departments = await prisma.department.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true } })
    const byKey = new Map<string, string>()
    for (const d of departments) {
      byKey.set(d.code.toLowerCase(), d.id)
      byKey.set(d.name.toLowerCase(), d.id)
    }
    for (const r of rows) {
      if (takenEmails.has(r.email)) issues.push({ rowNumber: r.rowNumber, column: "Email", message: "A user with this email already exists" })
      if (r.idCode && takenCodes.has(r.idCode)) issues.push({ rowNumber: r.rowNumber, column: "ID Code", message: "A user with this ID Code already exists" })
      r.departmentId = byKey.get(r.department.trim().toLowerCase()) ?? null
      if (!r.departmentId) issues.push({ rowNumber: r.rowNumber, column: "Department", message: `No active department called "${r.department}"` })
    }
    return issues
  },
  summarise(rows) {
    return { users: rows.length, generatedIdCodes: rows.filter((r) => !r.idCode).length }
  },
}

export function previewUserImport(buffer: Buffer, fileName: string): Promise<ImportPreview<UserImportRow>> {
  return runPreview(buffer, fileName, spec)
}

/** All rows or none, in one transaction. Sends no email: invites go out via sendPendingInvites (D-31). */
export async function commitUserImport(buffer: Buffer, fileName: string, actorId: string): Promise<{ created: number }> {
  return runCommit(buffer, fileName, spec, async (rows) => {
    // Hash outside the transaction: bcrypt is the slow part and needs no DB.
    // The temporary password is never sent; each invite issues a fresh one.
    // One hash for the whole file (review #2): bcrypt per row would blow Vercel's 60 s.
    // Nobody can sign in with it — every invite sets a fresh password.
    const unusableHash = await hashPassword(generateTemporaryPassword())
    return prisma.$transaction(
      async (tx) => {
        for (const r of rows) {
          const idCode = r.idCode ?? (await nextFreeUserCode(tx))
          const u = await tx.user.create({
            data: { idCode, email: r.email, fullName: r.fullName, role: r.role, departmentId: r.departmentId!, phone: r.phone, designation: r.designation, passwordHash: unusableHash, mustChangePassword: true, inviteSentAt: null },
            select: { id: true },
          })
          await writeAudit(tx, { entity: "USER", entityId: u.id, action: "IMPORT", changedBy: actorId, after: { email: r.email, idCode, role: r.role } })
        }
        return { created: rows.length }
      },
      { timeout: 60_000 }
    )
  })
}

/** Up to `limit` not-yet-invited active users per call; the admin screen loops until remaining = 0. */
export async function sendPendingInvites(actorId: string, limit = 25): Promise<{ sent: number; remaining: number }> {
  const batch = await prisma.user.findMany({
    where: { isActive: true, inviteSentAt: null },
    select: { id: true, email: true, fullName: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  })
  let sent = 0
  for (const u of batch) {
    const temporaryPassword = generateTemporaryPassword()
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true } })
    if (await sendInvite(u, temporaryPassword)) {
      await prisma.user.update({ where: { id: u.id }, data: { inviteSentAt: new Date() } })
      sent += 1
    }
  }
  const remaining = await prisma.user.count({ where: { isActive: true, inviteSentAt: null } })
  void actorId
  return { sent, remaining }
}
