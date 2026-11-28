import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { handoverWorld, makeAsset } from "../../test/items"
import { handover, returnAsset } from "../assignments/assignment.service"
import { correctAsset, getAsset, getAssetHistory, listAssets, myItems, recheck, requestRecheck, retire, setUsefulLife } from "./asset.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("who sees items", () => {
  it("the holder sees their own item without cost; anyone else without asset.view_all gets 404", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await expect(getAsset(id, w.emp.id)).rejects.toMatchObject({ statusCode: 404 })
    await handover(w.reqId, w.ito.id, { assetId: id, conditionOut: "NEW" })
    const mine = await getAsset(id, w.emp.id)
    expect(mine).toMatchObject({ status: "IN_USE", holder: { id: w.emp.id } })
    expect(mine).not.toHaveProperty("purchaseCost")
    await expect(getAsset(id, w.other.id)).rejects.toMatchObject({ statusCode: 404 })
    await expect(listAssets(w.emp.id, {})).rejects.toMatchObject({ statusCode: 403 })
    expect((await myItems(w.emp.id)).map((a) => a.id)).toEqual([id])
    await expect(getAssetHistory(id, w.other.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it("lists items with derived status and holder, filtered", async () => {
    const w = await handoverWorld(1)
    await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    const spare = await makeAsset(w.cat.id, { serialNumber: "FIND-ME" })
    const all = await listAssets(w.itm.id, {})
    expect(all.map((a) => a.status).sort()).toEqual(["IN_STORE", "IN_USE"])
    expect((await listAssets(w.itm.id, { status: "IN_STORE" })).map((a) => a.id)).toEqual([spare.id])
    expect((await listAssets(w.itm.id, { q: "find-me" })).map((a) => a.id)).toEqual([spare.id])
  })

  it("lists only the items whose useful life still needs confirming (the home page's link)", async () => {
    const w = await handoverWorld(1)
    const spare = await makeAsset(w.cat.id, { serialNumber: "SPARE-1" })
    await setUsefulLife(w.assets[0]!.id, w.itm.id, 48)
    expect((await listAssets(w.itm.id, { unconfirmed: true })).map((a) => a.id)).toEqual([spare.id])
    expect((await listAssets(w.itm.id, { unconfirmed: true, status: "IN_STORE" })).map((a) => a.id)).toEqual([spare.id])
  })
})

describe("item life", () => {
  it("history shows each holder, return and correction, oldest first", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await handover(w.reqId, w.ito.id, { assetId: id, conditionOut: "NEW" })
    await returnAsset(id, w.ito.id, { conditionIn: "GOOD" })
    await correctAsset(id, w.ito.id, { field: "model", value: "Latitude 5450", reason: "Typo at import" })
    const h = await getAssetHistory(id, w.itm.id)
    expect(h.map((e) => e.kind)).toEqual(["IMPORTED", "HANDED_OVER", "RETURNED", "CORRECTED"])
    expect(h[1]!.title).toContain(w.emp.idCode)
  })

  it("useful life is set and confirmed by the IT Manager only", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await expect(setUsefulLife(id, w.ito.id, 48)).rejects.toMatchObject({ statusCode: 403 })
    const a = await setUsefulLife(id, w.itm.id, 48)
    expect(a).toMatchObject({ usefulLifeMonths: 48, usefulLifeConfirmed: true })
  })

  it("retire: refused while in use or reserved, needs a reason, irreversible", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await expect(retire(id, w.itm.id, "Old")).rejects.toMatchObject({ statusCode: 409 })
    await handover(w.reqId, w.ito.id, { assetId: id, conditionOut: "NEW" })
    await expect(retire(id, w.itm.id, "Old")).rejects.toMatchObject({ statusCode: 409 })
    await returnAsset(id, w.ito.id, { conditionIn: "DAMAGED" })
    await expect(retire(id, w.itm.id, "")).rejects.toMatchObject({ statusCode: 400 })
    const r = await retire(id, w.itm.id, "Screen broken beyond repair")
    expect(r.status).toBe("RETIRED")
    await expect(retire(id, w.itm.id, "again")).rejects.toMatchObject({ statusCode: 409 })
  })

  it("correcting the warranty recomputes its end; a correction needs a reason; serials stay unique", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await prisma.asset.update({ where: { id }, data: { warrantyStart: new Date("2026-01-10T00:00:00+06:00"), warrantyMonths: 12, warrantyEnd: new Date("2027-01-10T00:00:00+06:00") } })
    await expect(correctAsset(id, w.ito.id, { field: "warrantyMonths", value: 24, reason: "" })).rejects.toMatchObject({ statusCode: 400 })
    const a = await correctAsset(id, w.ito.id, { field: "warrantyMonths", value: 24, reason: "Vendor gives 2 years" })
    expect(a.warrantyEnd).toBe("2028-01-10")
    const other = await makeAsset(w.cat.id, { serialNumber: "TAKEN-1" })
    await expect(correctAsset(id, w.ito.id, { field: "serialNumber", value: "taken-1", reason: "typo" })).rejects.toMatchObject({ statusCode: 400 })
    expect(other.id).toBeDefined()
    expect(await prisma.correction.count({ where: { entityId: id } })).toBe(1)
  })

  it("QC re-check: a fail retires the item with the reason; refused while someone holds it", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await expect(recheck(id, w.qc.id, { checklist: [{ item: "Powers on", ok: false }], result: "FAIL", note: "Dead" })).rejects.toMatchObject({ statusCode: 409 })
    await handover(w.reqId, w.ito.id, { assetId: id, conditionOut: "NEW" })
    await expect(requestRecheck(id, w.itm.id)).rejects.toMatchObject({ statusCode: 409 })
    await returnAsset(id, w.ito.id, { conditionIn: "FAIR" })
    await requestRecheck(id, w.itm.id)
    const r = await recheck(id, w.qc.id, { checklist: [{ item: "Powers on", ok: false }], result: "FAIL", note: "Won't boot" })
    expect(r).toMatchObject({ status: "RETIRED" })
    const a = await prisma.asset.findUniqueOrThrow({ where: { id } })
    expect(a.retirementReason).toBe("Failed QC re-check: Won't boot")
  })
})

describe("P6: a serial correction reaches the delivery record", () => {
  it("the received unit's serial follows the correction, so the old serial is free again", async () => {
    const { sentWorld } = await import("../../test/buying")
    const { receive } = await import("../receiving/receiving.service")
    const { inspect } = await import("../qc/qc.service")
    const w = await sentWorld(1)
    const r = await receive(w.poId, w.store.id, { units: [{ serialNumber: "TYPO1" }] })
    const { asset } = await inspect(r.units[0]!.id, w.qc.id, { checklist: [{ item: "Powers on", ok: true }], result: "PASS" })
    await correctAsset(asset!.id, w.itm.id, { field: "serialNumber", value: "REAL1", reason: "Typed wrong at receiving" })
    const unit = await prisma.receivedUnit.findUniqueOrThrow({ where: { id: r.units[0]!.id } })
    expect(unit).toMatchObject({ serialNumber: "REAL1", serialKey: "REAL1" })
  })
})
