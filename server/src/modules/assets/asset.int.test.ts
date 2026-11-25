import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { sentWorld } from "../../test/buying"
import { inspect } from "../qc/qc.service"
import { receive } from "../receiving/receiving.service"
import { assetLabels, getAsset, receiptLabels } from "./asset.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("assets and labels", () => {
  it("labels for a delivery cover only the units that passed", async () => {
    const w = await sentWorld(2)
    const r = await receive(w.poId, w.store.id, { units: [{ serialNumber: "L1", brand: "Dell", model: "5440" }, { serialNumber: "L2" }] })
    const { asset } = await inspect(r.units[0]!.id, w.qc.id, { checklist: [{ item: "Powers on", ok: true }], result: "PASS" })
    const labels = await receiptLabels(r.id, w.store.id)
    expect(labels).toEqual([{ tag: "RG-AST-00001", name: "Dell 5440", url: expect.stringMatching(new RegExp(`/assets/${asset!.id}$`)) }])
    expect(await assetLabels(asset!.id, w.qc.id)).toHaveLength(1)
    await expect(receiptLabels(r.id, w.emp.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it("an asset hides cost from QC and shows it to the Store", async () => {
    const w = await sentWorld(1)
    const r = await receive(w.poId, w.store.id, { units: [{ serialNumber: "C1" }] })
    const { asset } = await inspect(r.units[0]!.id, w.qc.id, { checklist: [{ item: "Powers on", ok: true }], result: "PASS" })
    expect(await getAsset(asset!.id, w.qc.id)).not.toHaveProperty("purchaseCost")
    expect(await getAsset(asset!.id, w.store.id)).toMatchObject({ purchaseCost: "62500.00" })
    await expect(getAsset(asset!.id, w.emp.id)).rejects.toMatchObject({ statusCode: 404 })
  })
})
