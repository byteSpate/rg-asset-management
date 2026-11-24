import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeDepartment, makeUser } from "../../test/factories"
import { renderRequisitionLetter } from "./requisition.letter"
import { availableAssets, cancel, createDraft, deptDecide, getRequisition, itDecide, letterSource, listRequisitions, submit, trackingBoard, updateDraft } from "./requisition.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

async function world() {
  const sales = await makeDepartment("SALES", "Sales")
  const hr = await makeDepartment("HR", "Human Resources")
  const it = await makeDepartment("IT", "Information Technology")
  const emp = await makeUser({ departmentId: sales.id })
  const reviewer = await makeUser({ role: "DEPT_REVIEWER", departmentId: sales.id })
  const itm = await makeUser({ role: "IT_MANAGER", departmentId: it.id })
  const officer = await makeUser({ role: "IT_OFFICER", departmentId: it.id })
  const proc = await makeUser({ role: "PROCUREMENT", departmentId: it.id })
  const cat = await prisma.assetCategory.create({ data: { code: "LAPTOP", name: "Laptop", classification: "IT", qcChecklist: ["Powers on"] } })
  const chair = await prisma.assetCategory.create({ data: { code: "CHAIR", name: "Chair", classification: "NON_IT", requiresSerial: false, qcChecklist: ["No damage"] } })
  return { sales, hr, it, emp, reviewer, itm, officer, proc, cat, chair }
}

const draftInput = (categoryId: string, quantity = 1) => ({ categoryId, quantity, specification: "14 inch, 16 GB RAM", purpose: "New joiner", urgency: "NORMAL" as const })

async function submitted(w: Awaited<ReturnType<typeof world>>, quantity = 1) {
  const d = await createDraft(w.emp.id, draftInput(w.cat.id, quantity))
  await submit(d.id, w.emp.id)
  return d.id
}

async function openEntries(id: string) {
  return prisma.requisitionStageEntry.count({ where: { requisitionId: id, leftAt: null } })
}

async function makeAsset(categoryId: string, tag: string, reservedFor?: string) {
  return prisma.asset.create({ data: { assetTag: tag, categoryId, name: "Laptop", source: "GO_LIVE_IMPORT", reservedForRequisitionId: reservedFor ?? null } })
}

describe("draft and submit", () => {
  it("a draft has no reference; submit gives REQ-<year>-0001 and puts it with the department", async () => {
    const w = await world()
    const d = await createDraft(w.emp.id, draftInput(w.cat.id))
    expect(d.refNo).toBeNull()
    expect(d.stage).toBe("DRAFT")
    await updateDraft(d.id, w.emp.id, { quantity: 2 })
    const s = await submit(d.id, w.emp.id)
    expect(s.refNo).toMatch(/^REQ-\d{4}-0001$/)
    expect(s.stage).toBe("DEPT_REVIEW")
    const open = await prisma.requisitionStageEntry.findFirstOrThrow({ where: { requisitionId: d.id, leftAt: null } })
    expect(open).toMatchObject({ stage: "DEPT_REVIEW", holderRole: "DEPT_REVIEWER" })
    expect(await prisma.notification.count({ where: { userId: w.reviewer.id } })).toBe(1)
  })

  it("routes to HR reviewers when the requester is their department's only reviewer (Review Focus 1)", async () => {
    const w = await world()
    const hrReviewer = await makeUser({ role: "DEPT_REVIEWER", departmentId: w.hr.id })
    await prisma.userPermission.create({ data: { userId: hrReviewer.id, key: "requisition.dept_review_any", granted: true, updatedBy: "test" } })
    const d = await createDraft(w.reviewer.id, draftInput(w.cat.id))
    await submit(d.id, w.reviewer.id)
    expect(await prisma.notification.count({ where: { userId: hrReviewer.id } })).toBe(1)
    const s = await deptDecide(d.id, hrReviewer.id, { approve: true })
    expect(s.stage).toBe("IT_DECISION")
  })

  it("refuses to submit when nobody but the requester can check it (Review Focus 1)", async () => {
    const w = await world()
    const d = await createDraft(w.reviewer.id, draftInput(w.cat.id))
    await expect(submit(d.id, w.reviewer.id)).rejects.toMatchObject({ statusCode: 409, message: expect.stringMatching(/No one can check requisitions from Sales/) })
  })

  it("only the requester can edit or submit their draft", async () => {
    const w = await world()
    const d = await createDraft(w.emp.id, draftInput(w.cat.id))
    await expect(updateDraft(d.id, w.reviewer.id, { quantity: 3 })).rejects.toMatchObject({ statusCode: 404 })
    await expect(submit(d.id, w.itm.id)).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe("department check", () => {
  it("a reviewer cannot approve their own requisition", async () => {
    const w = await world()
    await makeUser({ role: "DEPT_REVIEWER", departmentId: w.sales.id })
    const d = await createDraft(w.reviewer.id, draftInput(w.cat.id))
    await submit(d.id, w.reviewer.id)
    await expect(deptDecide(d.id, w.reviewer.id, { approve: true })).rejects.toMatchObject({ statusCode: 403 })
  })

  it("a reviewer from another department cannot decide", async () => {
    const w = await world()
    const id = await submitted(w)
    const other = await makeUser({ role: "DEPT_REVIEWER", departmentId: w.hr.id })
    await expect(deptDecide(id, other.id, { approve: true })).rejects.toMatchObject({ statusCode: 403 })
  })

  it("reject needs a reason, and the requester sees it", async () => {
    const w = await world()
    const id = await submitted(w)
    await expect(deptDecide(id, w.reviewer.id, { approve: false, note: " " })).rejects.toMatchObject({ statusCode: 400 })
    await deptDecide(id, w.reviewer.id, { approve: false, note: "Not in this year's budget" })
    const v = await getRequisition(id, w.emp.id)
    expect(v).toMatchObject({ publicStatus: "REJECTED", rejectionReason: "Not in this year's budget" })
    expect(v).not.toHaveProperty("stages")
    expect(await openEntries(id)).toBe(0)
  })

  it("two approvals at the same moment: exactly one wins, the other gets 409 (Review Focus 2)", async () => {
    const w = await world()
    const second = await makeUser({ role: "DEPT_REVIEWER", departmentId: w.sales.id })
    const id = await submitted(w)
    const results = await Promise.allSettled([deptDecide(id, w.reviewer.id, { approve: true }), deptDecide(id, second.id, { approve: true })])
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult
    expect(failed.reason).toMatchObject({ statusCode: 409 })
    expect(await openEntries(id)).toBe(1)
    expect(await prisma.requisitionStageEntry.count({ where: { requisitionId: id, stage: "IT_DECISION" } })).toBe(1)
  })
})

describe("IT decision", () => {
  async function atItDecision(w: Awaited<ReturnType<typeof world>>, quantity = 1) {
    const id = await submitted(w, quantity)
    await deptDecide(id, w.reviewer.id, { approve: true })
    return id
  }

  it("from store reserves exactly the chosen units and goes to the IT Officer", async () => {
    const w = await world()
    const id = await atItDecision(w, 2)
    const a = await makeAsset(w.cat.id, "RG-AST-00001")
    const b = await makeAsset(w.cat.id, "RG-AST-00002")
    await makeAsset(w.cat.id, "RG-AST-00003")
    expect((await availableAssets(w.cat.id)).map((x) => x.assetTag)).toEqual(["RG-AST-00001", "RG-AST-00002", "RG-AST-00003"])
    const v = await itDecide(id, w.itm.id, { decision: "FROM_STORE", assetIds: [a.id, b.id] })
    expect(v).toMatchObject({ stage: "AWAITING_HANDOVER", fulfilment: "FROM_STORE" })
    expect(await prisma.asset.count({ where: { reservedForRequisitionId: id } })).toBe(2)
    expect(await prisma.notification.count({ where: { userId: w.officer.id } })).toBe(1)
    expect(await availableAssets(w.cat.id)).toHaveLength(1)
  })

  it("from store refuses a reserved unit, the wrong category or the wrong count, and reserves nothing (Review Focus 3)", async () => {
    const w = await world()
    const other = await atItDecision(w)
    const id = await atItDecision(w, 2)
    const a = await makeAsset(w.cat.id, "RG-AST-00001")
    const taken = await makeAsset(w.cat.id, "RG-AST-00002", other)
    const chair = await makeAsset(w.chair.id, "RG-AST-00003")
    await expect(itDecide(id, w.itm.id, { decision: "FROM_STORE", assetIds: [a.id, taken.id] })).rejects.toMatchObject({ statusCode: 409 })
    await expect(itDecide(id, w.itm.id, { decision: "FROM_STORE", assetIds: [a.id, chair.id] })).rejects.toMatchObject({ statusCode: 409 })
    await expect(itDecide(id, w.itm.id, { decision: "FROM_STORE", assetIds: [a.id] })).rejects.toMatchObject({ statusCode: 400 })
    expect(await prisma.asset.count({ where: { reservedForRequisitionId: id } })).toBe(0)
    expect((await prisma.requisition.findUniqueOrThrow({ where: { id } })).stage).toBe("IT_DECISION")
  })

  it("purchase sends it to Procurement; the employee then sees only 'being processed' (Review Focus 4)", async () => {
    const w = await world()
    const id = await atItDecision(w)
    await itDecide(id, w.itm.id, { decision: "PURCHASE" })
    const full = await getRequisition(id, w.itm.id)
    expect(full).toMatchObject({ stage: "QUOTATION", fulfilment: "PURCHASE" })
    expect(await prisma.notification.count({ where: { userId: w.proc.id } })).toBe(1)
    const mine = await getRequisition(id, w.emp.id)
    expect(mine).toMatchObject({ publicStatus: "PROCESSING" })
    expect(mine).not.toHaveProperty("stages")
    expect(mine).not.toHaveProperty("stage")
    expect(JSON.stringify(mine)).not.toContain(w.itm.id)
  })

  it("only the IT Manager decides; reject needs a reason", async () => {
    const w = await world()
    const id = await atItDecision(w)
    await expect(itDecide(id, w.reviewer.id, { decision: "PURCHASE" })).rejects.toMatchObject({ statusCode: 403 })
    await expect(itDecide(id, w.itm.id, { decision: "REJECT" })).rejects.toMatchObject({ statusCode: 400 })
    const v = await itDecide(id, w.itm.id, { decision: "REJECT", note: "Use the spare in IT" })
    expect(v.stage).toBe("REJECTED")
  })
})

describe("cancel", () => {
  it("the requester can withdraw before the IT decision", async () => {
    const w = await world()
    const id = await submitted(w)
    await deptDecide(id, w.reviewer.id, { approve: true })
    const v = await cancel(id, w.emp.id)
    expect(v).toMatchObject({ publicStatus: "CANCELLED" })
    expect(await openEntries(id)).toBe(0)
  })

  it("after the IT decision only the IT Manager can cancel, with a reason, and reservations are released", async () => {
    const w = await world()
    const id = await submitted(w)
    await deptDecide(id, w.reviewer.id, { approve: true })
    const a = await makeAsset(w.cat.id, "RG-AST-00001")
    await itDecide(id, w.itm.id, { decision: "FROM_STORE", assetIds: [a.id] })
    await expect(cancel(id, w.emp.id)).rejects.toMatchObject({ statusCode: 403 })
    await expect(cancel(id, w.itm.id)).rejects.toMatchObject({ statusCode: 400 })
    await cancel(id, w.itm.id, "Employee moved to another office")
    expect((await prisma.asset.findUniqueOrThrow({ where: { id: a.id } })).reservedForRequisitionId).toBeNull()
  })
})

describe("lists and tracking", () => {
  it("scopes lists by role and hides other people's drafts", async () => {
    const w = await world()
    const id = await submitted(w)
    await createDraft(w.emp.id, draftInput(w.cat.id))
    expect(await listRequisitions(w.emp.id, { scope: "mine" })).toHaveLength(2)
    expect((await listRequisitions(w.reviewer.id, { scope: "dept_review" })).map((r) => r.id)).toEqual([id])
    expect(await listRequisitions(w.itm.id, { scope: "it_decision" })).toHaveLength(0)
    await expect(listRequisitions(w.emp.id, { scope: "all" })).rejects.toMatchObject({ statusCode: 403 })
  })

  it("an outsider gets 404 for a requisition", async () => {
    const w = await world()
    const id = await submitted(w)
    const qc = await makeUser({ role: "QC", departmentId: w.it.id })
    await expect(getRequisition(id, qc.id)).rejects.toMatchObject({ statusCode: 404 })
  })

  it("the tracking board marks a requisition stuck past tracking.stuckDays", async () => {
    const w = await world()
    const id = await submitted(w)
    const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000)
    await prisma.$executeRaw`UPDATE "RequisitionStageEntry" SET "enteredAt" = ${fourDaysAgo} WHERE "requisitionId" = ${id} AND "leftAt" IS NULL`
    const rows = await trackingBoard()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ item: "Laptop ×1", department: "Sales", stage: "DEPT_REVIEW", daysWithHolder: 4, stuck: true })
  })
})

describe("review fixes", () => {
  it("the requester's letter has no reviewer or IT Manager names after the IT decision (Critical 1)", async () => {
    const w = await world()
    const id = await submitted(w)
    await deptDecide(id, w.reviewer.id, { approve: true })
    await itDecide(id, w.itm.id, { decision: "PURCHASE" })
    const html = renderRequisitionLetter(await letterSource(id, w.emp.id))
    expect(html).toContain(w.emp.fullName)
    expect(html).not.toContain(w.reviewer.fullName)
    expect(html).not.toContain(w.itm.fullName)
    const full = renderRequisitionLetter(await letterSource(id, w.itm.id))
    expect(full).toContain(w.reviewer.fullName)
  })

  it("a requester's cancel that waited behind the IT decision is refused (Important 1)", async () => {
    const w = await world()
    const id = await submitted(w)
    await deptDecide(id, w.reviewer.id, { approve: true })
    let cancelling: Promise<unknown> | undefined
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Requisition" WHERE id = ${id} FOR UPDATE`
      cancelling = cancel(id, w.emp.id).catch((e) => e)
      await new Promise((r) => setTimeout(r, 300))
      const now = new Date()
      await tx.requisitionStageEntry.updateMany({ where: { requisitionId: id, leftAt: null }, data: { leftAt: now, exitAction: "APPROVED", actorId: w.itm.id } })
      await tx.requisitionStageEntry.create({ data: { requisitionId: id, stage: "QUOTATION", holderRole: "PROCUREMENT", enteredAt: now } })
      await tx.requisition.update({ where: { id }, data: { stage: "QUOTATION", fulfilment: "PURCHASE" } })
    })
    const result = await cancelling
    expect(result).toMatchObject({ statusCode: 403 })
    expect((await prisma.requisition.findUniqueOrThrow({ where: { id } })).stage).toBe("QUOTATION")
  })

  it("a draft save that waited behind a submit is refused (Important 1)", async () => {
    const w = await world()
    const d = await createDraft(w.emp.id, draftInput(w.cat.id))
    let saving: Promise<unknown> | undefined
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Requisition" WHERE id = ${d.id} FOR UPDATE`
      saving = updateDraft(d.id, w.emp.id, { quantity: 9 }).catch((e) => e)
      await new Promise((r) => setTimeout(r, 300))
      await tx.requisition.update({ where: { id: d.id }, data: { stage: "DEPT_REVIEW", refNo: "REQ-2026-0099" } })
    })
    expect(await saving).toMatchObject({ statusCode: 409 })
    expect((await prisma.requisition.findUniqueOrThrow({ where: { id: d.id } })).quantity).toBe(1)
  })

  it("HR sees another department's check only when it was routed to HR (Important 4)", async () => {
    const w = await world()
    const hrReviewer = await makeUser({ role: "DEPT_REVIEWER", departmentId: w.hr.id })
    await prisma.userPermission.create({ data: { userId: hrReviewer.id, key: "requisition.dept_review_any", granted: true, updatedBy: "test" } })
    const normal = await submitted(w) // Sales has Karim, so HR is not asked
    expect((await listRequisitions(hrReviewer.id, { scope: "dept_review" })).map((r) => r.id)).not.toContain(normal)
    const routed = await createDraft(w.reviewer.id, draftInput(w.cat.id)) // the only Sales reviewer asks
    await submit(routed.id, w.reviewer.id)
    const rows = await listRequisitions(hrReviewer.id, { scope: "dept_review" })
    expect(rows.map((r) => r.id)).toEqual([routed.id])
    expect(rows[0]!.waitingForMe).toBe(true)
  })

  it("two IT decisions at once: one wins, the loser reserves nothing (Review Focus 2)", async () => {
    const w = await world()
    const second = await makeUser({ role: "IT_MANAGER", departmentId: w.it.id })
    const id = await submitted(w)
    await deptDecide(id, w.reviewer.id, { approve: true })
    const a = await makeAsset(w.cat.id, "RG-AST-00001")
    const results = await Promise.allSettled([
      itDecide(id, w.itm.id, { decision: "FROM_STORE", assetIds: [a.id] }),
      itDecide(id, second.id, { decision: "PURCHASE" }),
    ])
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1)
    expect(await openEntries(id)).toBe(1)
    const r = await prisma.requisition.findUniqueOrThrow({ where: { id } })
    expect(await prisma.asset.count({ where: { reservedForRequisitionId: id } })).toBe(r.fulfilment === "FROM_STORE" ? 1 : 0)
  })

  it("the one-open-entry index exists in the database (Important 5)", async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE indexname = 'RequisitionStageEntry_one_open'`
    expect(rows).toHaveLength(1)
  })
})
