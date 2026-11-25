import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { handoverWorld, makeAsset } from "../../test/items"
import { acknowledge, assign, correctHandover, handover, returnAsset } from "./assignment.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

const stage = async (id: string) => (await prisma.requisition.findUniqueOrThrow({ where: { id } })).stage
const openOf = (assetId: string) => prisma.assetAssignment.findMany({ where: { assetId, returnedAt: null } })

describe("handover", () => {
  it("hands each reserved item to the requester; the requisition closes with the last one", async () => {
    const w = await handoverWorld(2)
    const a1 = await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW", note: "With charger" })
    expect(a1).toMatchObject({ userId: w.emp.id, conditionOut: "NEW", acknowledgedAt: null })
    expect(await stage(w.reqId)).toBe("AWAITING_HANDOVER")
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: w.assets[0]!.id } })).reservedForRequisitionId).toBeNull()
    await handover(w.reqId, w.ito.id, { assetId: w.assets[1]!.id, conditionOut: "NEW" })
    expect(await stage(w.reqId)).toBe("CLOSED")
    const req = await prisma.requisition.findUniqueOrThrow({ where: { id: w.reqId } })
    expect(req.closedAt).not.toBeNull()
    await expect(handover(w.reqId, w.ito.id, { assetId: w.assets[1]!.id, conditionOut: "NEW" })).rejects.toMatchObject({ statusCode: 409 })
    expect(await prisma.notification.count({ where: { userId: w.emp.id, kind: "HANDED_OVER" } })).toBe(2)
  })

  it("two IT Officers handing over the same item at once: one wins", async () => {
    const w = await handoverWorld(1)
    const res = await Promise.allSettled([
      handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" }),
      handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" }),
    ])
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(res.find((r) => r.status === "rejected")).toMatchObject({ reason: { statusCode: 409 } })
    expect(await openOf(w.assets[0]!.id)).toHaveLength(1)
  })

  it("refuses an item not reserved for this requisition, and anyone without assignment.manage", async () => {
    const w = await handoverWorld(1)
    const stray = await makeAsset(w.cat.id)
    await expect(handover(w.reqId, w.ito.id, { assetId: stray.id, conditionOut: "NEW" })).rejects.toMatchObject({ statusCode: 409 })
    await expect(handover(w.reqId, w.itm.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe("acknowledge, return, assign, correct", () => {
  it("only the holder acknowledges, and only once", async () => {
    const w = await handoverWorld(1)
    const a = await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    await expect(acknowledge(a.id, w.other.id)).rejects.toMatchObject({ statusCode: 404 })
    const done = await acknowledge(a.id, w.emp.id)
    expect(done.acknowledgedAt).not.toBeNull()
    await expect(acknowledge(a.id, w.emp.id)).rejects.toMatchObject({ statusCode: 409 })
  })

  it("return puts the item back in the store; assign gives it to someone else; history keeps both", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await handover(w.reqId, w.ito.id, { assetId: id, conditionOut: "NEW" })
    await expect(assign(id, w.ito.id, { userId: w.other.id, conditionOut: "GOOD" })).rejects.toMatchObject({ statusCode: 409 })
    await returnAsset(id, w.ito.id, { conditionIn: "GOOD", note: "Moved to a desktop" })
    expect(await openOf(id)).toHaveLength(0)
    await assign(id, w.ito.id, { userId: w.other.id, conditionOut: "GOOD" })
    const all = await prisma.assetAssignment.findMany({ where: { assetId: id }, orderBy: { assignedAt: "asc" } })
    expect(all.map((a) => [a.userId, a.returnReason])).toEqual([[w.emp.id, "RETURNED"], [w.other.id, null]])
    await expect(returnAsset(id, w.ito.id, { conditionIn: "GOOD" })).resolves.toBeDefined()
    await expect(returnAsset(id, w.ito.id, { conditionIn: "GOOD" })).rejects.toMatchObject({ statusCode: 409 })
  })

  it("assign refuses an inactive person, a reserved item and a retired item", async () => {
    const w = await handoverWorld(1)
    await expect(assign(w.assets[0]!.id, w.ito.id, { userId: w.other.id, conditionOut: "GOOD" })).rejects.toMatchObject({ statusCode: 409 })
    const free = await makeAsset(w.cat.id)
    await prisma.user.update({ where: { id: w.other.id }, data: { isActive: false } })
    await expect(assign(free.id, w.ito.id, { userId: w.other.id, conditionOut: "GOOD" })).rejects.toMatchObject({ statusCode: 400 })
    const gone = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: gone.id }, data: { lifecycle: "RETIRED", retiredAt: new Date() } })
    await expect(assign(gone.id, w.ito.id, { userId: w.emp.id, conditionOut: "GOOD" })).rejects.toMatchObject({ statusCode: 409 })
  })

  it("correct handover closes the wrong one as CORRECTION and opens the right one", async () => {
    const w = await handoverWorld(1)
    const id = w.assets[0]!.id
    await handover(w.reqId, w.ito.id, { assetId: id, conditionOut: "NEW" })
    await expect(correctHandover(id, w.ito.id, { userId: w.other.id, reason: "" })).rejects.toMatchObject({ statusCode: 400 })
    await correctHandover(id, w.ito.id, { userId: w.other.id, reason: "Given to the wrong Nusrat" })
    const all = await prisma.assetAssignment.findMany({ where: { assetId: id }, orderBy: { assignedAt: "asc" } })
    expect(all.map((a) => [a.userId, a.returnReason])).toEqual([[w.emp.id, "CORRECTION"], [w.other.id, null]])
    expect(all[1]!.requisitionId).toBe(w.reqId)
  })
})

describe("from store only offers free items (P1 leftover)", () => {
  it("an item someone holds, or one waiting for its check, is not offered and cannot be reserved", async () => {
    const { availableAssets, createDraft, submit, deptDecide, itDecide } = await import("../requisitions/requisition.service")
    const w = await handoverWorld(1)
    await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    const checking = await makeAsset(w.cat.id)
    await prisma.asset.update({ where: { id: checking.id }, data: { needsCheck: true } })
    const free = await makeAsset(w.cat.id)
    expect((await availableAssets(w.cat.id)).map((a) => a.id)).toEqual([free.id])
    const d = await createDraft(w.other.id, { categoryId: w.cat.id, quantity: 1, specification: "x", purpose: "y", urgency: "NORMAL" })
    await submit(d.id, w.other.id)
    await deptDecide(d.id, w.reviewer.id, { approve: true })
    await expect(itDecide(d.id, w.itm.id, { decision: "FROM_STORE", assetIds: [w.assets[0]!.id] })).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe("waiting for me (P4)", () => {
  it("the IT Officer sees the handover; the employee sees 'confirm you received it' until they do", async () => {
    const { __resetProvidersForTests, collectWaiting } = await import("../dashboard/dashboard.waiting")
    const { registerAssignmentQueues } = await import("./assignment.waiting")
    const { getAccess } = await import("../../core/permissions.service")
    __resetProvidersForTests()
    registerAssignmentQueues()
    const w = await handoverWorld(1)
    const kinds = async (id: string) => (await collectWaiting({ userId: id, access: await getAccess(id) })).map((i) => i.kind)
    expect(await kinds(w.ito.id)).toEqual(["REQ_HANDOVER"])
    const a = await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    expect(await kinds(w.ito.id)).toEqual([])
    expect(await kinds(w.emp.id)).toEqual(["ACKNOWLEDGE"])
    await acknowledge(a.id, w.emp.id)
    expect(await kinds(w.emp.id)).toEqual([])
    expect(await kinds(w.itm.id)).toEqual(["USEFUL_LIFE"])
  })
})

describe("P4 review fixes", () => {
  it("I-1: a handover racing a cancel ends with one winner and a 409, never a 500", async () => {
    const { cancel } = await import("../requisitions/requisition.service")
    for (let round = 0; round < 3; round++) {
      await resetDb()
      const w = await handoverWorld(2)
      const res = await Promise.allSettled([
        handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" }),
        cancel(w.reqId, w.itm.id, "Not needed any more"),
      ])
      for (const r of res) if (r.status === "rejected") expect(r.reason).toMatchObject({ statusCode: 409 })
    }
  })

  it("I-2: an item waiting for its QC re-check can't be reserved-and-rechecked or handed out", async () => {
    const { requestRecheck } = await import("../assets/asset.service")
    const w = await handoverWorld(1)
    await expect(requestRecheck(w.assets[0]!.id, w.itm.id)).rejects.toMatchObject({ statusCode: 409 })
    const free = await makeAsset(w.cat.id)
    await requestRecheck(free.id, w.itm.id)
    await expect(assign(free.id, w.ito.id, { userId: w.other.id, conditionOut: "GOOD" })).rejects.toMatchObject({ statusCode: 409 })
  })
})
