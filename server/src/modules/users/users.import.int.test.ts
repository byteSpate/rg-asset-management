import ExcelJS from "exceljs"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({ status: "LOGGED", dispatchId: "d" })) }))
vi.mock("../../core/mailer", () => ({ sendMail }))
const { hashSpy } = vi.hoisted(() => ({ hashSpy: vi.fn() }))
vi.mock("../auth/auth.utils", async (orig) => {
  const real = await orig<typeof import("../auth/auth.utils")>()
  return { ...real, hashPassword: (p: string) => (hashSpy(p), real.hashPassword(p)) }
})

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeDepartment, makeUser } from "../../test/factories"
import { commitUserImport, previewUserImport, sendPendingInvites } from "./users.import"

const HEADERS = ["ID Code", "Full name", "Email", "Role", "Department", "Phone", "Designation"]

async function sheet(rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet("Users")
  ws.addRow(HEADERS)
  for (const r of rows) ws.addRow(r)
  return Buffer.from(await wb.xlsx.writeBuffer())
}

beforeEach(async () => {
  await resetDb()
  vi.clearAllMocks()
  await makeDepartment("IT", "Information Technology")
})
afterAll(() => prisma.$disconnect())

describe("staff Excel import", () => {
  it("previews valid rows, accepting Role by label or enum and Department by code or name", async () => {
    const buf = await sheet([
      ["rg-1", "Karim", "Karim@Rising.com", "IT Manager", "it", "", ""],
      ["", "Rahim", "rahim@rising.com", "EMPLOYEE", "information technology", "", "Officer"],
    ])
    const p = await previewUserImport(buf, "u.xlsx")
    expect(p.issues).toEqual([])
    expect(p.rows.map((r) => [r.idCode, r.email, r.role])).toEqual([["RG-1", "karim@rising.com", "IT_MANAGER"], [null, "rahim@rising.com", "EMPLOYEE"]])
  })
  it("flags a duplicate email inside the file on both rows", async () => {
    const p = await previewUserImport(await sheet([["", "A", "a@r.com", "Employee", "IT"], ["", "B", "A@r.com", "Employee", "IT"]]), "u.xlsx")
    expect(p.issues.filter((i) => i.column === "Email").map((i) => i.rowNumber).sort()).toEqual([2, 3])
  })
  it("flags an email that already exists in the database", async () => {
    await makeUser({ email: "taken@r.com" })
    const p = await previewUserImport(await sheet([["", "A", "taken@r.com", "Employee", "IT"]]), "u.xlsx")
    expect(p.issues).toContainEqual(expect.objectContaining({ rowNumber: 2, column: "Email" }))
  })
  it("flags an unknown department and never creates one", async () => {
    const p = await previewUserImport(await sheet([["", "A", "a@r.com", "Employee", "Marketing"]]), "u.xlsx")
    expect(p.issues).toContainEqual(expect.objectContaining({ column: "Department" }))
    expect(await prisma.department.count()).toBe(1)
  })
  it("commits all rows or none: one bad row → nothing created", async () => {
    await expect(commitUserImport(await sheet([["", "A", "a@r.com", "Employee", "IT"], ["", "B", "b@r.com", "Wizard", "IT"]]), "u.xlsx", "admin")).rejects.toMatchObject({ statusCode: 400 })
    expect(await prisma.user.count()).toBe(0)
  })
  it("commit sends no email; sendPendingInvites sends 25 and reports what's left", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => ["", `P${i}`, `p${i}@r.com`, "Employee", "IT"])
    const r = await commitUserImport(await sheet(rows), "u.xlsx", "admin")
    expect(r.created).toBe(30)
    expect(sendMail).not.toHaveBeenCalled()
    expect(await sendPendingInvites("admin")).toEqual({ sent: 25, remaining: 5 })
    expect(await sendPendingInvites("admin")).toEqual({ sent: 5, remaining: 0 })
    expect(sendMail).toHaveBeenCalledTimes(30)
  })
  it("commit hashes once for the whole file, not once per row (review #2: Vercel 60 s)", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => ["", `Q${i}`, `q${i}@r.com`, "Employee", "IT"])
    hashSpy.mockClear()
    await commitUserImport(await sheet(rows), "u.xlsx", "admin")
    expect(hashSpy).toHaveBeenCalledTimes(1)
  })
})
