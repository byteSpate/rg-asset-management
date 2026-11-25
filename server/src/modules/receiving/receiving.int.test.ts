import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { dhakaYear } from "../../core/clock"
import { resetDb } from "../../test/db"
import { sentWorld } from "../../test/buying"
import { getReceipt, listAwaitingDelivery, receive } from "./receiving.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const stage = async (id: string) => (await prisma.requisition.findUniqueOrThrow({ where: { id } })).stage
const poStatus = async (id: string) => (await prisma.purchaseOrder.findUniqueOrThrow({ where: { id } })).status

describe("receiving", () => {
  it("receiving 1 of 2 makes a GRN, part-receives the PO, moves the requisition to QC and tells QC", async () => {
    const w = await sentWorld(2)
    const r = await receive(w.poId, w.store.id, { invoiceNo: "INV-77", invoiceTotal: 62500, units: [{ serialNumber: " sn-001 ", brand: "Dell", model: "Latitude" }] })
    expect(r.grnNo).toBe(`GRN-${dhakaYear(new Date())}-0001`)
    expect(r.units).toHaveLength(1)
    expect(r.units[0]).toMatchObject({ serialNumber: "sn-001", status: "AWAITING_QC" })
    expect(await poStatus(w.poId)).toBe("PARTIALLY_RECEIVED")
    expect(await stage(w.reqId)).toBe("QC")
    const open = await prisma.requisitionStageEntry.findFirstOrThrow({ where: { requisitionId: w.reqId, leftAt: null } })
    expect(open.holderRole).toBe("QC")
    expect(await prisma.notification.count({ where: { userId: w.qc.id } })).toBe(1)
  })

  it("receiving everything marks the PO received", async () => {
    const w = await sentWorld(2)
    await receive(w.poId, w.store.id, { units: [{ serialNumber: "A1" }, { serialNumber: "A2" }] })
    expect(await poStatus(w.poId)).toBe("RECEIVED")
    expect(await stage(w.reqId)).toBe("QC")
  })

  it("refuses more than is outstanding", async () => {
    const w = await sentWorld(2)
    await receive(w.poId, w.store.id, { units: [{ serialNumber: "A1" }] })
    await expect(receive(w.poId, w.store.id, { units: [{ serialNumber: "A2" }, { serialNumber: "A3" }] })).rejects.toMatchObject({ statusCode: 409 })
  })

  it("two Store phones racing for the last unit: one wins, the other gets 409", async () => {
    const w = await sentWorld(1)
    const results = await Promise.allSettled([
      receive(w.poId, w.store.id, { units: [{ serialNumber: "R1" }] }),
      receive(w.poId, w.store.id, { units: [{ serialNumber: "R2" }] }),
    ])
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { statusCode: 409 } })
    expect(await prisma.receivedUnit.count()).toBe(1)
  })

  it("a serial typed twice in one delivery names the second unit and stores nothing", async () => {
    const w = await sentWorld(2)
    await expect(receive(w.poId, w.store.id, { units: [{ serialNumber: "X1" }, { serialNumber: " x1" }] })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("units.1.serialNumber") })
    expect(await prisma.goodsReceipt.count()).toBe(0)
  })

  it("a serial already in the store is refused", async () => {
    const w = await sentWorld(2)
    await prisma.asset.create({ data: { assetTag: "RG-AST-09999", categoryId: w.cat.id, name: "Old laptop", serialNumber: "OLD-1", source: "GO_LIVE_IMPORT" } })
    await expect(receive(w.poId, w.store.id, { units: [{ serialNumber: "old-1" }] })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("units.0.serialNumber") })
  })

  it("a serial is required for a category that tracks serials", async () => {
    const w = await sentWorld(1)
    await expect(receive(w.poId, w.store.id, { units: [{ serialNumber: "  " }] })).rejects.toMatchObject({ statusCode: 400, message: expect.stringContaining("units.0.serialNumber") })
  })

  it("only the Store can receive, and only a sent PO", async () => {
    const w = await sentWorld(1)
    await expect(receive(w.poId, w.qc.id, { units: [{ serialNumber: "Q1" }] })).rejects.toMatchObject({ statusCode: 403 })
    await prisma.purchaseOrder.update({ where: { id: w.poId }, data: { status: "CANCELLED" } })
    await expect(receive(w.poId, w.store.id, { units: [{ serialNumber: "Q1" }] })).rejects.toMatchObject({ statusCode: 409 })
  })

  it("keeps what the scanner read", async () => {
    const w = await sentWorld(1)
    const r = await receive(w.poId, w.store.id, { invoiceNo: "INV-9", units: [{ serialNumber: "S9" }], ocr: { rawText: "Invoice No: INV-9", extracted: { invoiceNo: "INV-9" }, durationMs: 1800 } })
    const g = await prisma.goodsReceipt.findUniqueOrThrow({ where: { id: r.id }, include: { ocrResult: true } })
    expect(g.ocrResult).toMatchObject({ provider: "tesseract.js", status: "DONE", durationMs: 1800 })
  })

  it("QC sees the units but not the invoice total or vendor", async () => {
    const w = await sentWorld(1)
    const r = await receive(w.poId, w.store.id, { invoiceTotal: 62500, units: [{ serialNumber: "V1" }] })
    const forStore = await getReceipt(r.id, w.store.id)
    expect(forStore.invoiceTotal).toBe("62500.00")
    const forQc = await getReceipt(r.id, w.qc.id)
    expect(forQc).not.toHaveProperty("invoiceTotal")
    expect(forQc).not.toHaveProperty("vendorName")
    expect(forQc.units).toHaveLength(1)
    await expect(getReceipt(r.id, w.emp.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it("lists POs waiting for delivery with what is outstanding", async () => {
    const w = await sentWorld(2)
    await receive(w.poId, w.store.id, { units: [{ serialNumber: "L1" }] })
    const rows = await listAwaitingDelivery(w.store.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ poId: w.poId, quantity: 2, outstanding: 1 })
  })
})

describe("waiting for me", () => {
  it("the Store sees the PO to receive and QC sees each unit", async () => {
    const { __resetProvidersForTests, collectWaiting } = await import("../dashboard/dashboard.waiting")
    const { registerReceivingQueues } = await import("./receiving.waiting")
    const { getAccess } = await import("../../core/permissions.service")
    __resetProvidersForTests()
    registerReceivingQueues()
    const w = await sentWorld(2)
    expect((await collectWaiting({ userId: w.store.id, access: await getAccess(w.store.id) })).map((i) => i.kind)).toEqual(["PO_RECEIVE"])
    await receive(w.poId, w.store.id, { units: [{ serialNumber: "W1" }, { serialNumber: "W2" }] })
    expect(await collectWaiting({ userId: w.store.id, access: await getAccess(w.store.id) })).toEqual([])
    expect((await collectWaiting({ userId: w.qc.id, access: await getAccess(w.qc.id) })).map((i) => i.kind)).toEqual(["QC_CHECK", "QC_CHECK"])
  })
})
