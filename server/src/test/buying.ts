import prisma from "../config/prisma"
import { createDraft, deptDecide, itDecide, submit } from "../modules/requisitions/requisition.service"
import { createVendor } from "../modules/vendors/vendors.service"
import { makeDepartment, makeUser } from "./factories"

/** A requisition that the IT Manager sent to buying, with two vendors on the list. */
export async function buyingWorld(quantity = 2) {
  const sales = await makeDepartment("SALES", "Sales")
  const it = await makeDepartment("IT", "Information Technology")
  const emp = await makeUser({ departmentId: sales.id })
  const reviewer = await makeUser({ role: "DEPT_REVIEWER", departmentId: sales.id })
  const itm = await makeUser({ role: "IT_MANAGER", departmentId: it.id })
  const proc = await makeUser({ role: "PROCUREMENT", departmentId: it.id })
  const qc = await makeUser({ role: "QC", departmentId: it.id })
  const store = await makeUser({ role: "STORE", departmentId: it.id })
  const cat = await prisma.assetCategory.create({ data: { code: "LAPTOP", name: "Laptop", classification: "IT", qcChecklist: ["Powers on"] } })
  const d = await createDraft(emp.id, { categoryId: cat.id, quantity, specification: "14 inch, 16 GB", purpose: "New joiners", urgency: "NORMAL" })
  await submit(d.id, emp.id)
  await deptDecide(d.id, reviewer.id, { approve: true })
  await itDecide(d.id, itm.id, { decision: "PURCHASE" })
  const star = await createVendor({ name: "Star Tech", email: "sales@star.test" }, itm.id)
  const ryans = await createVendor({ name: "Ryans", email: "b2b@ryans.test" }, itm.id)
  return { reqId: d.id, emp, reviewer, itm, proc, qc, store, cat, star, ryans, quantity }
}

