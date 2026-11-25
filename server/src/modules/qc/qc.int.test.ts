import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { sentWorld } from "../../test/buying"
import { makeUser } from "../../test/factories"
import { receive } from "../receiving/receiving.service"
import { getUnit, inspect, qcQueue } from "./qc.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const stage = async (id: string) => (await prisma.requisition.findUniqueOrThrow({ where: { id } })).stage
const poStatus = async (id: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id } })).status
const ok = [{ item: "Powers on", ok: true }]

async function delivered(quantity = 2, serials = ["S1", "S2"]) {
  const w = await sentWorld(quantity)
  const r = await receive(w.poId, w.store.id, { units: serials.map((serialNumber) => ({ serialNumber, brand: "Dell", model: "Latitude 5440" })) })
  return { ...w, receipt: r, unitIds: r.units.map((u) => u.id) }
}

describe("QC inspection", () => {
  it("checklist must be exactly the category's items", async () => {
    const w = await delivered(1, ["S1"])
    await expect(inspect(w.unitIds[0]!, w.qc.id, { checklist: [], result: "PASS" })).rejects.toMatchObject({ statusCode: 400 })
    await expect(inspect(w.unitIds[0]!, w.qc.id, { checklist: [...ok, { item: "Extra", ok: true }], result: "PASS" })).rejects.toMatchObject({ statusCode: 400 })
  })

  it("a pass needs every item ok; a fail needs a note", async () => {
    const w = await delivered(1, ["S1"])
    await expect(inspect(w.unitIds[0]!, w.qc.id, { checklist: [{ item: "Powers on", ok: false }], result: "PASS" })).rejects.toMatchObject({ statusCode: 400 })
    await expect(inspect(w.unitIds[0]!, w.qc.id, { checklist: ok, result: "FAIL", note: "" })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("note") })
  })

  it("a pass creates the asset with its tag, warranty and reservation", async () => {
    const w = await delivered(1, ["S1"])
    const r = await inspect(w.unitIds[0]!, w.qc.id, { checklist: ok, result: "PASS" })
    expect(r.asset).toMatchObject({ assetTag: "RG-AST-00001", serialNumber: "S1", brand: "Dell", status: "RESERVED", warrantyMonths: 12, usefulLifeConfirmed: false })
    const a = await prisma.asset.findUniqueOrThrow({ where: { assetTag: "RG-AST-00001" } })
    expect(a.reservedForRequisitionId).toBe(w.reqId)
    expect(a.purchaseCost?.toFixed(2)).toBe("62500.00")
    expect(a.vendorId).toBe(w.star.id)
    const g = await prisma.goodsReceipt.findUniqueOrThrow({ where: { id: w.receipt.id } })
    const plus12 = new Date(g.receivedAt.getTime() + 6 * 3600_000)
    plus12.setUTCFullYear(plus12.getUTCFullYear() + 1)
    expect(a.warrantyEnd?.toISOString().slice(0, 10)).toBe(plus12.toISOString().slice(0, 10))
    expect(await stage(w.reqId)).toBe("AWAITING_HANDOVER")
  })

  it("falls back to the category's warranty when the quotation had none", async () => {
    const w = await sentWorld(1, { warrantyMonths: null })
    await prisma.assetCategory.update({ where: { id: w.cat.id }, data: { defaultWarrantyMonths: 24, defaultUsefulLifeMonths: 36 } })
    const r = await receive(w.poId, w.store.id, { units: [{ serialNumber: "W1" }] })
    const res = await inspect(r.units[0]!.id, w.qc.id, { checklist: ok, result: "PASS" })
    expect(res.asset).toMatchObject({ warrantyMonths: 24, usefulLifeMonths: 36 })
  })

  it("a unit is inspected once, even by two QC officers at the same moment", async () => {
    const w = await delivered(1, ["S1"])
    const other = await makeUser({ role: "QC", departmentId: w.qc.departmentId })
    const res = await Promise.allSettled([
      inspect(w.unitIds[0]!, w.qc.id, { checklist: ok, result: "PASS" }),
      inspect(w.unitIds[0]!, other.id, { checklist: ok, result: "PASS" }),
    ])
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(res.find((r) => r.status === "rejected")).toMatchObject({ reason: { statusCode: 409 } })
    expect(await prisma.asset.count()).toBe(1)
    expect(await prisma.qcInspection.count()).toBe(1)
    await expect(inspect(w.unitIds[0]!, w.qc.id, { checklist: ok, result: "PASS" })).rejects.toMatchObject({ statusCode: 409 })
  })

  it("fail one, replacement arrives, pass it: ready for handover only once all have passed", async () => {
    const w = await delivered(2, ["S1", "S2"])
    await inspect(w.unitIds[0]!, w.qc.id, { checklist: ok, result: "PASS" })
    expect(await stage(w.reqId)).toBe("QC")
    await inspect(w.unitIds[1]!, w.qc.id, { checklist: [{ item: "Powers on", ok: false }], result: "FAIL", note: "Dead on arrival" })
    expect(await stage(w.reqId)).toBe("AWAITING_DELIVERY")
    expect(await poStatus(w.poId)).toBe("PARTIALLY_RECEIVED")
    expect(await prisma.notification.count({ where: { userId: { in: [w.proc.id, w.store.id] }, kind: "QC_FAILED" } })).toBe(2)
    const again = await receive(w.poId, w.store.id, { units: [{ serialNumber: "S3" }] })
    expect(await stage(w.reqId)).toBe("QC")
    expect(await poStatus(w.poId)).toBe("RECEIVED")
    const itOfficer = await makeUser({ role: "IT_OFFICER", departmentId: w.qc.departmentId })
    await inspect(again.units[0]!.id, w.qc.id, { checklist: ok, result: "PASS" })
    expect(await stage(w.reqId)).toBe("AWAITING_HANDOVER")
    expect(await prisma.notification.count({ where: { userId: itOfficer.id, kind: "READY_FOR_HANDOVER" } })).toBe(1)
    expect(await prisma.asset.count({ where: { reservedForRequisitionId: w.reqId } })).toBe(2)
  })

  it("only QC can inspect; QC never sees cost", async () => {
    const w = await delivered(1, ["S1"])
    await expect(inspect(w.unitIds[0]!, w.store.id, { checklist: ok, result: "PASS" })).rejects.toMatchObject({ statusCode: 403 })
    const u = await getUnit(w.unitIds[0]!, w.qc.id)
    expect(u.checklist).toEqual(["Powers on"])
    expect(JSON.stringify(u)).not.toContain("62500")
    const r = await inspect(w.unitIds[0]!, w.qc.id, { checklist: ok, result: "PASS" })
    expect(r.asset).not.toHaveProperty("purchaseCost")
    expect(await qcQueue(w.qc.id)).toHaveLength(0)
  })
})
