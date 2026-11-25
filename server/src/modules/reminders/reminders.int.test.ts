import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeUser } from "../../test/factories"
import { handoverWorld, makeAsset } from "../../test/items"
import { runStuckDigest, runUsefulLifeEnding, runWarrantyReminders } from "./reminders"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const NOW = new Date("2026-12-01T03:00:00Z") // 09:00 in Dhaka, 1 Dec
const dhaka = (ymd: string) => new Date(`${ymd}T00:00:00+06:00`)

describe("daily jobs", () => {
  it("warranty: one reminder per threshold, never twice, even when run twice", async () => {
    const w = await handoverWorld(1)
    const soon = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: soon.id }, data: { warrantyEnd: dhaka("2026-12-31") } }) // 30 days
    const later = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: later.id }, data: { warrantyEnd: dhaka("2027-03-01") } })
    const r1 = await runWarrantyReminders(NOW)
    const r2 = await runWarrantyReminders(NOW)
    expect(r1.summary).toContain("1 item")
    expect(r2.summary).toContain("0 items")
    // IT Manager and IT Officer are the default recipients.
    expect(await prisma.notification.count({ where: { kind: "WARRANTY_REMINDER" } })).toBe(2)
    // 7 days out it sends again, once.
    await runWarrantyReminders(new Date("2026-12-24T03:00:00Z"))
    await runWarrantyReminders(new Date("2026-12-24T03:00:00Z"))
    expect(await prisma.notification.count({ where: { kind: "WARRANTY_REMINDER" } })).toBe(4)
  })

  it("warranty: an item found with 5 days left gets one reminder, not two", async () => {
    const w = await handoverWorld(1)
    const a = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: a.id }, data: { warrantyEnd: dhaka("2026-12-06") } })
    await runWarrantyReminders(NOW)
    expect(await prisma.notification.count({ where: { kind: "WARRANTY_REMINDER" } })).toBe(2)
    await runWarrantyReminders(new Date("2026-12-02T03:00:00Z"))
    expect(await prisma.notification.count({ where: { kind: "WARRANTY_REMINDER" } })).toBe(2)
  })

  it("useful life ending within 30 days: once per item, to the IT Manager", async () => {
    const w = await handoverWorld(1)
    const a = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: a.id }, data: { purchaseDate: dhaka("2023-12-20"), usefulLifeMonths: 36 } })
    await runUsefulLifeEnding(NOW)
    await runUsefulLifeEnding(NOW)
    expect(await prisma.notification.findMany({ where: { kind: "USEFUL_LIFE_ENDING" }, select: { userId: true } })).toEqual([{ userId: w.itm.id }])
  })

  it("stuck digest: Management gets one a day listing requisitions past the threshold", async () => {
    const w = await handoverWorld(1)
    const boss = await makeUser({ role: "MANAGEMENT", departmentId: w.it.id })
    await prisma.requisitionStageEntry.updateMany({ where: { requisitionId: w.reqId, leftAt: null }, data: { enteredAt: new Date("2026-11-20T03:00:00Z") } })
    const r = await runStuckDigest(NOW)
    await runStuckDigest(NOW)
    expect(r.summary).toContain("1 stuck")
    const n = await prisma.notification.findMany({ where: { kind: "STUCK_DIGEST" } })
    expect(n.map((x) => x.userId)).toEqual([boss.id])
    expect(n[0]!.body).toContain("Awaiting handover")
  })
})

describe("P4 review fixes", () => {
  it("I-3: items whose useful life ended long ago (go-live stock) don't each get a reminder", async () => {
    const w = await handoverWorld(1)
    const old = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: old.id }, data: { purchaseDate: dhaka("2018-01-01"), usefulLifeMonths: 36 } })
    const r = await runUsefulLifeEnding(NOW)
    expect(r.summary).toContain("0 items")
  })
})

describe("management digest (P5)", () => {
  it("one email a week to Management, counts only, no money", async () => {
    const { runManagementDigest } = await import("./reminders")
    const w = await handoverWorld(1)
    const boss = await makeUser({ role: "MANAGEMENT", departmentId: w.it.id })
    const r1 = await runManagementDigest(NOW)
    await runManagementDigest(new Date(NOW.getTime() + 2 * 86_400_000)) // same ISO week
    const n = await prisma.notification.findMany({ where: { kind: "MANAGEMENT_DIGEST" } })
    expect(n.map((x) => x.userId)).toEqual([boss.id])
    expect(r1.summary).toContain("sent")
    expect(n[0]!.body).toMatch(/Requisitions opened: \d+/)
    expect(n[0]!.body).not.toMatch(/৳|BDT|Tk/)
  })
})

describe("P6: reminders follow a corrected warranty", () => {
  it("a warranty corrected to a new end date gets its reminders again", async () => {
    const w = await handoverWorld(1)
    const a = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: a.id }, data: { warrantyEnd: dhaka("2026-12-31") } })
    await runWarrantyReminders(NOW)
    await prisma.asset.update({ where: { id: a.id }, data: { warrantyEnd: dhaka("2027-06-30") } })
    await runWarrantyReminders(new Date("2027-06-01T03:00:00Z"))
    expect(await prisma.notification.count({ where: { kind: "WARRANTY_REMINDER" } })).toBe(4)
  })
})
