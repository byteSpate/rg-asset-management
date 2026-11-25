import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeUser } from "../../test/factories"
import { handoverWorld, makeAsset } from "../../test/items"
import { sentWorld } from "../../test/buying"
import { handover } from "../assignments/assignment.service"
import { inspect } from "../qc/qc.service"
import { receive } from "../receiving/receiving.service"
import { runReport } from "./reports.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const NOW = new Date("2026-12-01T06:00:00Z")
const keys = (t: { columns: { key: string }[] }) => t.columns.map((c) => c.key)

describe("reports", () => {
  it("Focus 1: purchases needs report.purchase and price.view; register hides cost without price.view", async () => {
    const w = await handoverWorld(1)
    const fin = await makeUser({ role: "FINANCE", departmentId: w.it.id })
    await expect(runReport("purchases", {}, w.ito.id, NOW)).rejects.toMatchObject({ statusCode: 403 })
    await expect(runReport("purchases", {}, fin.id, NOW)).rejects.toMatchObject({ statusCode: 403 })
    await expect(runReport("register", {}, w.emp.id, NOW)).rejects.toMatchObject({ statusCode: 403 })
    const forFinance = await runReport("register", {}, fin.id, NOW)
    expect(keys(forFinance)).not.toContain("cost")
    const forItm = await runReport("register", {}, w.itm.id, NOW)
    expect(keys(forItm)).toContain("cost")
    expect(forItm.rows).toHaveLength(1)
  })

  it("register and holders follow custody; filters work", async () => {
    const w = await handoverWorld(1)
    await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    await makeAsset(w.cat.id)
    const all = await runReport("register", {}, w.itm.id, NOW)
    expect(all.rows.map((r) => r.status).sort()).toEqual(["In store", "In use"])
    const sales = await runReport("register", { departmentId: w.sales.id }, w.itm.id, NOW)
    expect(sales.rows).toHaveLength(1)
    expect(sales.rows[0]).toMatchObject({ holder: `${w.emp.fullName} (${w.emp.idCode})`, department: "Sales" })
    const h = await runReport("holders", {}, w.itm.id, NOW)
    expect(h.rows).toEqual([expect.objectContaining({ idCode: w.emp.idCode, tag: w.assets[0]!.assetTag, acknowledged: "No" })])
  })

  it("Focus 5: ageing lists open requisitions by longest wait and leaves closed ones out", async () => {
    const w = await handoverWorld(1)
    await prisma.requisitionStageEntry.updateMany({ where: { requisitionId: w.reqId, leftAt: null }, data: { enteredAt: new Date("2026-11-20T06:00:00Z") } })
    const r = await runReport("ageing", {}, w.itm.id, NOW)
    expect(r.rows).toEqual([expect.objectContaining({ stage: "Ready for handover", daysAtStage: 11 })])
    await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    expect((await runReport("ageing", {}, w.itm.id, NOW)).rows).toEqual([])
  })

  it("warranty and useful life windows", async () => {
    const w = await handoverWorld(1)
    const a = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: a.id }, data: { warrantyEnd: new Date("2027-01-15T00:00:00+06:00"), purchaseDate: new Date("2024-01-01T00:00:00+06:00"), usefulLifeMonths: 36 } })
    expect((await runReport("warranty", { days: 30 }, w.itm.id, NOW)).rows).toHaveLength(0)
    expect((await runReport("warranty", { days: 60 }, w.itm.id, NOW)).rows).toEqual([expect.objectContaining({ tag: a.assetTag, daysLeft: 45 })])
    expect((await runReport("useful-life", { days: 90 }, w.itm.id, NOW)).rows).toEqual([expect.objectContaining({ tag: a.assetTag, ends: "2027-01-01" })])
  })

  it("purchases by vendor and QC by vendor", async () => {
    const w = await sentWorld(2)
    const r = await receive(w.poId, w.store.id, { units: [{ serialNumber: "P1" }, { serialNumber: "P2" }] })
    await inspect(r.units[0]!.id, w.qc.id, { checklist: [{ item: "Powers on", ok: true }], result: "PASS" })
    await inspect(r.units[1]!.id, w.qc.id, { checklist: [{ item: "Powers on", ok: false }], result: "FAIL", note: "Dead" })
    const p = await runReport("purchases", {}, w.itm.id, new Date())
    expect(p.rows).toEqual([{ vendor: "Star Tech", orders: 1, total: 125000 }])
    expect(p.totals).toMatchObject({ total: 125000 })
    const q = await runReport("qc", {}, w.itm.id, new Date())
    expect(q.rows).toEqual([{ vendor: "Star Tech", passed: 1, failed: 1, passRate: "50%" }])
  })
})

describe("P5 review fixes (reports)", () => {
  it("I1: a recent re-check is not counted as a first inspection", async () => {
    const w = await sentWorld(1)
    const r = await receive(w.poId, w.store.id, { units: [{ serialNumber: "RC1" }] })
    await inspect(r.units[0]!.id, w.qc.id, { checklist: [{ item: "Powers on", ok: true }], result: "PASS" })
    // The pass happened long ago; a re-check failed last week.
    await prisma.$executeRaw`ALTER TABLE "QcInspection" DISABLE TRIGGER "QcInspection_no_update_delete"`
    await prisma.qcInspection.updateMany({ data: { inspectedAt: new Date("2026-01-01T06:00:00Z") } })
    await prisma.$executeRaw`ALTER TABLE "QcInspection" ENABLE TRIGGER "QcInspection_no_update_delete"`
    await prisma.qcInspection.create({ data: { unitId: r.units[0]!.id, inspectorId: w.qc.id, checklist: [], result: "FAIL", note: "re-check" } })
    const q = await runReport("qc", {}, w.itm.id, new Date())
    expect(q.rows).toEqual([])
    const { dashboardCharts } = await import("./charts")
    expect((await dashboardCharts(w.itm.id)).qcByVendor).toEqual([])
  })
})

describe("pilot measures (05 §5)", () => {
  it("OCR field accuracy compares what the scanner read with what was saved; double sends are counted", async () => {
    const w = await sentWorld(3)
    await receive(w.poId, w.store.id, { invoiceNo: "INV-9", invoiceDate: "2026-11-20", invoiceTotal: 125000, units: [{ serialNumber: "S1" }, { serialNumber: "S2" }], ocr: { rawText: "x", extracted: { invoiceNo: "INV-9", invoiceDate: "2026-11-21", total: 125000, serials: ["S1", "S9"] }, durationMs: 900 } })
    // A scan that read nothing still counts: the Store typed the invoice no. and a serial by hand.
    await receive(w.poId, w.store.id, { invoiceNo: "X-1", units: [{ serialNumber: "S3" }], ocr: { rawText: "", extracted: { serials: [] }, durationMs: 500 } })
    // A first send that failed and was retried is one email to the vendor, not a double send.
    await prisma.poDispatch.create({ data: { poId: w.poId, to: "v@x.test", cc: [], kind: "SEND", status: "FAILED", sentBy: w.itm.id, sentAt: new Date() } })
    await prisma.poDispatch.create({ data: { poId: w.poId, to: "v@x.test", cc: [], kind: "SEND", status: "SENT", sentBy: w.itm.id, sentAt: new Date() } })
    const t = await runReport("pilot", {}, w.itm.id, new Date())
    const byKey = Object.fromEntries(t.rows.map((r) => [r.key, r.value]))
    // GRN 1: no. right, date wrong, total right, serials 1 of 2. GRN 2: no. missed, serial missed. 3 of 7.
    expect(byKey.ocrFields).toBe("3 of 7 (43%)")
    expect(byKey.untaggedHandovers).toBe(0)
    expect(byKey.doubleSentPos).toBe(0)
  })
})
