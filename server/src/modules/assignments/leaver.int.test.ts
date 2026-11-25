import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { handoverWorld, makeAsset } from "../../test/items"
import { deactivateUser } from "../users/users.service"
import { assign, handover } from "./assignment.service"
import { registerLeaverHook } from "./leaver"

beforeAll(() => registerLeaverHook())
beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("an employee leaves", () => {
  it("their items come back as needs-check, their open requisitions are cancelled, history stays", async () => {
    const w = await handoverWorld(1)
    await handover(w.reqId, w.ito.id, { assetId: w.assets[0]!.id, conditionOut: "NEW" })
    const spare = await makeAsset(w.cat.id)
    await assign(spare.id, w.ito.id, { userId: w.emp.id, conditionOut: "GOOD" })
    // An open requisition with an item already reserved for it.
    const reserved = await makeAsset(w.cat.id)
    const { createDraft, submit, deptDecide, itDecide } = await import("../requisitions/requisition.service")
    const d = await createDraft(w.emp.id, { categoryId: w.cat.id, quantity: 1, specification: "x", purpose: "y", urgency: "NORMAL" })
    await submit(d.id, w.emp.id)
    await deptDecide(d.id, w.reviewer.id, { approve: true })
    await itDecide(d.id, w.itm.id, { decision: "FROM_STORE", assetIds: [reserved.id] })

    await deactivateUser(w.emp.id, w.admin.id)

    const rows = await prisma.assetAssignment.findMany({ where: { userId: w.emp.id } })
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.returnReason === "LEFT_COMPANY" && r.conditionIn === "UNKNOWN" && r.returnNote === "returned on leaving")).toBe(true)
    const items = await prisma.asset.findMany({ where: { id: { in: [w.assets[0]!.id, spare.id] } } })
    expect(items.every((a) => a.needsCheck)).toBe(true)
    const req = await prisma.requisition.findUniqueOrThrow({ where: { id: d.id } })
    expect(req.stage).toBe("CANCELLED")
    const entry = await prisma.requisitionStageEntry.findFirstOrThrow({ where: { requisitionId: d.id, exitAction: "CANCELLED" } })
    expect(entry.note).toBe("requester left")
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: reserved.id } })).reservedForRequisitionId).toBeNull()
    expect(await prisma.notification.count({ where: { userId: w.ito.id, kind: "LEAVER_ITEMS" } })).toBe(1)
    // The closed requisition stays closed.
    expect((await prisma.requisition.findUniqueOrThrow({ where: { id: w.reqId } })).stage).toBe("CLOSED")
  })
})
