/**
 * Local demo data: one person per role across three departments, so every
 * screen can be clicked through. NEVER run against staging or production:
 * it refuses unless the database name ends in "_test" or "_local".
 *
 *   cd server && DATABASE_URL=postgresql://postgres:postgres@localhost:5433/assets_test npm run seed:demo
 *
 * Everyone gets the same temporary password, printed once; the first sign-in
 * forces a change, exactly like a real invite.
 */
import "dotenv/config"

import prisma from "../src/config/prisma"
import type { Role } from "../src/generated/prisma/enums"
import { generateTemporaryPassword, hashPassword } from "../src/modules/auth/auth.utils"
import { ensureDefaultCategories } from "../src/modules/categories/categories.service"

const PEOPLE: { email: string; fullName: string; idCode: string; role: Role; dept: string; designation: string }[] = [
  { email: "admin@rising.test", fullName: "Pilot Admin", idCode: "RG-PILOT", role: "SYS_ADMIN", dept: "IT", designation: "System Administrator" },
  { email: "employee@rising.test", fullName: "Nusrat Jahan", idCode: "RG-1042", role: "EMPLOYEE", dept: "SALES", designation: "Sales Executive" },
  { email: "reviewer@rising.test", fullName: "Karim Hossain", idCode: "RG-1007", role: "DEPT_REVIEWER", dept: "SALES", designation: "Sales Manager" },
  { email: "hr@rising.test", fullName: "Farhana Akter", idCode: "RG-1003", role: "DEPT_REVIEWER", dept: "HR", designation: "HR Manager" },
  { email: "itmanager@rising.test", fullName: "Tanvir Rahman", idCode: "RG-1001", role: "IT_MANAGER", dept: "IT", designation: "IT Manager" },
  { email: "itofficer@rising.test", fullName: "Sabbir Ahmed", idCode: "RG-1012", role: "IT_OFFICER", dept: "IT", designation: "IT Officer" },
  { email: "procurement@rising.test", fullName: "Rumana Islam", idCode: "RG-1020", role: "PROCUREMENT", dept: "IT", designation: "Procurement Officer" },
  { email: "store@rising.test", fullName: "Jahid Hasan", idCode: "RG-1031", role: "STORE", dept: "IT", designation: "Store Officer" },
  { email: "qc@rising.test", fullName: "Mitu Das", idCode: "RG-1033", role: "QC", dept: "IT", designation: "QC Officer" },
  { email: "management@rising.test", fullName: "Shahidul Alam", idCode: "RG-1000", role: "MANAGEMENT", dept: "IT", designation: "Director" },
]

export async function main(): Promise<void> {
  const db = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1)
  if (!/_(test|local)$/.test(db)) throw new Error(`Refusing to seed demo data into "${db}". Use a *_test or *_local database.`)

  const deptIds = new Map<string, string>()
  for (const d of [{ code: "IT", name: "Information Technology" }, { code: "HR", name: "Human Resources" }, { code: "SALES", name: "Sales" }]) {
    // Reuse a department matching by code or name (test runs may leave one behind).
    const found = await prisma.department.findFirst({ where: { OR: [{ code: d.code }, { name: { equals: d.name, mode: "insensitive" } }] } })
    deptIds.set(d.code, (found ?? (await prisma.department.create({ data: d }))).id)
  }
  await ensureDefaultCategories()
  const hr = await prisma.user.findUnique({ where: { email: "hr@rising.test" } })

  const password = generateTemporaryPassword()
  const hash = await hashPassword(password)
  for (const p of PEOPLE) {
    const dept = { id: deptIds.get(p.dept)! }
    await prisma.user.upsert({
      where: { email: p.email },
      update: { passwordHash: hash, mustChangePassword: true },
      create: { email: p.email, fullName: p.fullName, idCode: p.idCode, role: p.role, departmentId: dept.id, designation: p.designation, passwordHash: hash, mustChangePassword: true, inviteSentAt: new Date() },
    })
  }
  // HR reviews any department (D-05 fallback).
  const hrUser = hr ?? (await prisma.user.findUniqueOrThrow({ where: { email: "hr@rising.test" } }))
  await prisma.userPermission.upsert({
    where: { userId_key: { userId: hrUser.id, key: "requisition.dept_review_any" } },
    update: { granted: true },
    create: { userId: hrUser.id, key: "requisition.dept_review_any", granted: true, updatedBy: "demo-seed" },
  })
  console.log(`demo users (${PEOPLE.length}): ${PEOPLE.map((p) => p.email).join(", ")}`)
  console.log(`temporary password for all of them: ${password}`)
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err)
      process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
}
