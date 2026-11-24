import assert from "node:assert/strict"
import test from "node:test"

import { decisionOptions, itemLabel, PUBLIC_STATUS_LABELS, STAGES, STAGE_LABELS } from "./requisitions"

test("every stage has a label", () => {
  assert.equal(STAGES.length, 13)
  for (const s of STAGES) assert.ok(STAGE_LABELS[s], s)
  assert.equal(STAGE_LABELS.DEPT_REVIEW, "Department check")
  assert.equal(STAGE_LABELS.AWAITING_HANDOVER, "Ready for handover")
})

test("the employee is told 'being processed' after the IT decision", () => {
  assert.equal(PUBLIC_STATUS_LABELS.PROCESSING, "Approved — your requisition is being processed")
})

test("itemLabel reads 'Laptop ×2'", () => {
  assert.equal(itemLabel("Laptop", 2), "Laptop ×2")
})

test("from store is offered only when enough units are free", () => {
  assert.deepEqual(decisionOptions({ available: 1, quantity: 2 }), { fromStore: false, purchase: true, reject: true })
  assert.deepEqual(decisionOptions({ available: 2, quantity: 2 }), { fromStore: true, purchase: true, reject: true })
})

test("only progress and completion read as success; cancelled is neutral (review)", async () => {
  const { statusTone } = await import("./requisitions")
  assert.equal(statusTone("PROCESSING"), "success")
  assert.equal(statusTone("COMPLETED"), "success")
  assert.equal(statusTone("REJECTED"), "danger")
  assert.equal(statusTone("CANCELLED"), "neutral")
  assert.equal(statusTone("WITH_DEPARTMENT"), "neutral")
})
