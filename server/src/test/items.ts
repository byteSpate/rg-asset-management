import prisma from "../config/prisma"
import { createDraft, deptDecide, itDecide, submit } from "../modules/requisitions/requisition.service"
import { makeDepartment, makeUser } from "./factories"

let tagN = 0
/** A store item, as the go-live import makes it. */
export async function makeAsset(categoryId: string, over: { serialNumber?: string; name?: string } = {}) {
  tagN += 1
  return prisma.asset.create({
    data: { assetTag: `RG-AST-${String(90000 + tagN)}`, categoryId, name: over.name ?? "Dell Latitude 5440", serialNumber: over.serialNumber ?? `SN-${Date.now()}-${tagN}`, source: "GO_LIVE_IMPORT", purchaseCost: 62500, warrantyMonths: 12 },
  })
}

/** A requisition the IT Manager filled from the store: AWAITING_HANDOVER with `quantity` reserved items. */
export async function handoverWorld(quantity = 2) {
  const sales = await makeDepartment("SALES", "Sales")
  const it = await makeDepartment("IT", "Information Technology")
  const emp = await makeUser({ departmentId: sales.id })
  const other = await makeUser({ departmentId: sales.id })
  const reviewer = await makeUser({ role: "DEPT_REVIEWER", departmentId: sales.id })
  const itm = await makeUser({ role: "IT_MANAGER", departmentId: it.id })
  const ito = await makeUser({ role: "IT_OFFICER", departmentId: it.id })
  const qc = await makeUser({ role: "QC", departmentId: it.id })
  const admin = await makeUser({ role: "SYS_ADMIN", departmentId: it.id })
  const cat = await prisma.assetCategory.create({ data: { code: "LAPTOP", name: "Laptop", classification: "IT", qcChecklist: ["Powers on"], defaultUsefulLifeMonths: 36 } })
  const assets = []
  for (let i = 0; i < quantity; i++) assets.push(await makeAsset(cat.id))
  const d = await createDraft(emp.id, { categoryId: cat.id, quantity, specification: "14 inch", purpose: "Work", urgency: "NORMAL" })
  await submit(d.id, emp.id)
  await deptDecide(d.id, reviewer.id, { approve: true })
  await itDecide(d.id, itm.id, { decision: "FROM_STORE", assetIds: assets.map((a) => a.id) })
  return { reqId: d.id, emp, other, reviewer, itm, ito, qc, admin, cat, assets, sales, it }
}
