import prisma from "../../config/prisma"

export interface PersonRow {
  id: string
  fullName: string
  idCode: string
  department: string
}

/** Active people by name or ID Code, for picking who gets an item. Name, ID Code and department only. */
export async function peopleDirectory(q: string): Promise<PersonRow[]> {
  const term = q.trim()
  if (term.length < 2) return []
  const users = await prisma.user.findMany({
    where: { isActive: true, OR: [{ fullName: { contains: term, mode: "insensitive" } }, { idCode: { contains: term, mode: "insensitive" } }] },
    select: { id: true, fullName: true, idCode: true, department: { select: { name: true } } },
    orderBy: { fullName: "asc" },
    take: 20,
  })
  return users.map((u) => ({ id: u.id, fullName: u.fullName, idCode: u.idCode, department: u.department.name }))
}
