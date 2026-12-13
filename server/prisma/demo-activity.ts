/**
 * Local demo activity on top of `seed:demo`, for training and click-through: stock items, one
 * requisition filled from the store and handed over, one bought and received (one QC pass, one fail).
 * NEVER run against staging or production: it refuses unless the database name ends in "_test" or "_local".
 *
 *   cd server && DATABASE_URL=…/assets_test npm run seed:demo && DATABASE_URL=…/assets_test DEMO_PASSWORD=… npm run seed:demo-activity
 *
 * DEMO_PASSWORD (optional) sets every demo user's password and skips the forced change, for local clicking only.
 */
import "dotenv/config"

import { assertDemoDatabase } from "./demo-guard"
import prisma from "../src/config/prisma"
import { hashPassword } from "../src/modules/auth/auth.utils"
import { handover } from "../src/modules/assignments/assignment.service"
import { submitPo } from "../src/modules/purchaseOrders/po.service"
import { inspect } from "../src/modules/qc/qc.service"
import { addQuotation, decideQuotation, selectQuotation, submitSelection } from "../src/modules/quotations/quotation.service"
import { receive } from "../src/modules/receiving/receiving.service"
import { createDraft, deptDecide, itDecide, moveStage, submit } from "../src/modules/requisitions/requisition.service"
import { createVendor } from "../src/modules/vendors/vendors.service"
import { ensureDemoVendors } from "./demo-vendors"
import { isMediaConfigured, signUpload, usesLocalStorage, type LocalSignedUpload } from "../src/core/media"
import { localDir, storeLocalFile } from "../src/core/media.local"

/** A one-page PDF that says what it is, built by hand so the seed needs no PDF library. */
function demoInvoicePdf(invoiceNo: string): Buffer {
  const text = `BT /F1 18 Tf 72 720 Td (Demo invoice ${invoiceNo}) Tj 0 -28 Td /F1 12 Tf (Made by seed:demo-activity. Not a real invoice.) Tj ET`
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]
  let out = "%PDF-1.4\n"
  const offsets = objects.map((body, i) => {
    const at = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return at
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, "latin1")
}

/**
 * Receiving needs an invoice file whenever file storage is on. With MEDIA_DRIVER=local the seed
 * stores a demo PDF through the same signed path the app uses; with no storage it sends none.
 */
async function demoInvoice(poId: string, storeId: string, invoiceNo: string) {
  if (!isMediaConfigured()) return null
  if (!usesLocalStorage()) {
    throw new Error("seed:demo-activity can't upload to Cloudinary. Run it with MEDIA_DRIVER=local, or with no file storage set.")
  }
  const signed = signUpload("INVOICE", poId, storeId) as LocalSignedUpload
  const stored = await storeLocalFile(localDir(), signed, { buffer: demoInvoicePdf(invoiceNo), originalname: "invoice.pdf" }, storeId)
  return { ...stored, fileName: `${invoiceNo}.pdf` }
}

export async function main(): Promise<void> {
  assertDemoDatabase(process.env.DATABASE_URL, process.env.DEMO_SEED_DATABASE)
  if (process.env.DEMO_PASSWORD) {
    await prisma.user.updateMany({ where: { email: { startsWith: "demo@" } }, data: { passwordHash: await hashPassword(process.env.DEMO_PASSWORD), mustChangePassword: false } })
  }
  const u = (e: string) => prisma.user.findUniqueOrThrow({ where: { email: `demo@${e}.com` } })
  const [emp, rev, itm, ito, proc, store, qc] = await Promise.all(["employee", "reviewer", "itmanager", "itofficer", "procurement", "store", "qc"].map(u))
  const laptop = await prisma.assetCategory.findFirstOrThrow({ where: { code: "LAPTOP" } })
  const monitor = await prisma.assetCategory.findFirstOrThrow({ where: { code: "MONITOR" } })
  const stock = []
  for (const [i, sn] of ["5CG1234ABC", "5CG1234ABD", "5CG1234ABE"].entries()) {
    stock.push(await prisma.asset.create({ data: { assetTag: `RG-AST-0000${i + 1}`, categoryId: laptop.id, name: "HP EliteBook 840 G9", brand: "HP", model: "EliteBook 840 G9", serialNumber: sn, source: "GO_LIVE_IMPORT", purchaseDate: new Date("2025-06-01T00:00:00+06:00"), purchaseCost: 98000, warrantyMonths: 18, warrantyStart: new Date("2025-06-01T00:00:00+06:00"), warrantyEnd: new Date("2026-12-01T00:00:00+06:00"), usefulLifeMonths: 36 } }))
  }
  await prisma.idCounter.upsert({ where: { id: "AST" }, update: { value: 3 }, create: { id: "AST", value: 3 } })
  const a = await createDraft(emp.id, { categoryId: laptop.id, quantity: 1, specification: "Laptop for field visits", purpose: "Replacing a broken laptop", urgency: "NORMAL" })
  await submit(a.id, emp.id)
  await deptDecide(a.id, rev.id, { approve: true })
  await itDecide(a.id, itm.id, { decision: "FROM_STORE", assetIds: [stock[0]!.id] })
  await handover(a.id, ito.id, { assetId: stock[0]!.id, conditionOut: "GOOD" })
  const b = await createDraft(emp.id, { categoryId: monitor.id, quantity: 2, specification: "24 inch IPS monitors", purpose: "Dual screens for the sales desk", urgency: "NORMAL" })
  await submit(b.id, emp.id)
  await deptDecide(b.id, rev.id, { approve: true })
  await itDecide(b.id, itm.id, { decision: "PURCHASE" })
  const v = await createVendor({ name: "Star Tech", email: "sales@star.test" }, itm.id)
  await createVendor({ name: "Ryans Computers", email: "b2b@ryans.test" }, itm.id)
  await ensureDemoVendors(itm.id)
  const q = await addQuotation(b.id, proc.id, { vendorId: v.id, unitPrice: 21500, quantity: 2, otherCharges: 0, warrantyMonths: 36 })
  await selectQuotation(q.id, proc.id, "Cheapest")
  await submitSelection(b.id, proc.id)
  await decideQuotation(b.id, itm.id, { approve: true })
  const po = await prisma.purchaseOrder.findFirstOrThrow({ where: { requisitionId: b.id } })
  await submitPo(po.id, proc.id)
  // Marked sent without emailing (a demo vendor has no inbox).
  await prisma.$transaction(async (tx) => {
    await moveStage(tx, b.id, "po_approve", itm.id, { audit: "APPROVE" })
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: "SENT", approvedBy: itm.id, approvedAt: new Date(), sentAt: new Date(), vendorName: v.name, vendorEmail: v.email, approvedByName: itm.fullName } })
  })
  const invoice = await demoInvoice(po.id, store.id, "STI-10457")
  const r = await receive(po.id, store.id, { invoiceNo: "STI-10457", invoiceTotal: 43000, invoice, units: [{ serialNumber: "CN0ABC123", brand: "Dell", model: "P2422H" }, { serialNumber: "CN0ABC124", brand: "Dell", model: "P2422H" }] })
  const list = monitor.qcChecklist as string[]
  await inspect(r.units[0]!.id, qc.id, { checklist: list.map((item) => ({ item, ok: true })), result: "PASS" })
  await inspect(r.units[1]!.id, qc.id, { checklist: list.map((item) => ({ item, ok: false })), result: "FAIL", note: "Dead pixels" })
  console.log("demo activity added")
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err)
      process.exitCode = 1
    })
    .finally(() => prisma.$disconnect())
}
