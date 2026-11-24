/**
 * First-run data: the departments and one System Administrator.
 * Safe to run any number of times — nothing is created twice and an existing
 * admin's password is never reset.
 *
 *   SEED_DEPARTMENTS="IT:Information Technology,HR:Human Resources"
 *   SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_NAME="System Admin" SEED_ADMIN_ID_CODE=RG-ADMIN
 */
import prisma from "../src/config/prisma"
import { generateTemporaryPassword, hashPassword } from "../src/modules/auth/auth.utils"
import { ensureDefaultCategories } from "../src/modules/categories/categories.service"

export function parseDepartments(raw: string): { code: string; name: string }[] {
  return raw
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const [code, ...rest] = pair.split(":")
      const name = rest.join(":").trim()
      if (!code?.trim() || !name) throw new Error(`SEED_DEPARTMENTS entry "${pair}" must be CODE:Name`)
      return { code: code.trim().toUpperCase(), name }
    })
}

export async function main(): Promise<void> {
  const departments = parseDepartments(process.env.SEED_DEPARTMENTS ?? "IT:Information Technology,HR:Human Resources")
  for (const d of departments) {
    await prisma.department.upsert({ where: { code: d.code }, update: {}, create: d })
  }
  console.log(`departments: ${departments.map((d) => d.code).join(", ")}`)
  await ensureDefaultCategories()
  console.log("categories: defaults ensured")

  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@rising.local").trim().toLowerCase()
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    console.log(`admin exists: ${email}`)
    return
  }
  const itDept = await prisma.department.findFirstOrThrow({ where: { code: departments[0]!.code } })
  const password = generateTemporaryPassword()
  await prisma.user.create({
    data: {
      email,
      fullName: process.env.SEED_ADMIN_NAME ?? "System Administrator",
      idCode: (process.env.SEED_ADMIN_ID_CODE ?? "RG-ADMIN").trim().toUpperCase(),
      role: "SYS_ADMIN",
      departmentId: itDept.id,
      passwordHash: await hashPassword(password),
      mustChangePassword: true,
      inviteSentAt: new Date(),
    },
  })
  // Printed once. It is a temporary password: the first sign-in forces a change.
  console.log(`admin created: ${email}  temporary password: ${password}`)
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err)
      process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
}
