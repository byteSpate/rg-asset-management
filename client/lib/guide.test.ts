import assert from "node:assert/strict"
import test from "node:test"

import type { Role, StageEntry } from "./api/types"
import { demoAccountFor, DEMO_ACCOUNTS, nextStep, pathSteps, ROLE_GUIDE, whatToDo } from "./guide"
import type { RequisitionStage } from "./requisitions"

const NO = { edit: false, submit: false, deptDecide: false, itDecide: false, cancel: false, cancelNeedsNote: false, manageQuotes: false, approveQuote: false, managePo: false, approvePo: false }

function entry(stage: RequisitionStage, holderRole: Role, holderLabel: string, open: boolean, holderUserId: string | null = null): StageEntry {
  return { stage, holderRole, holderLabel, holderUserId, enteredAt: "2026-11-01T00:00:00Z", leftAt: open ? null : "2026-11-02T00:00:00Z", exitAction: null, actorName: null, note: null }
}

function req(stage: RequisitionStage, stages: StageEntry[], can = NO, fulfilment: "FROM_STORE" | "PURCHASE" | null = null) {
  return { stage, fulfilment, stages, can }
}

test("it is the IT Manager's turn when the server says they may decide", () => {
  const r = req("IT_DECISION", [entry("IT_DECISION", "IT_MANAGER", "IT Manager", true)], { ...NO, itDecide: true })
  const s = nextStep(r, { id: "u1", role: "IT_MANAGER" })
  assert.equal(s.mine, true)
  assert.match(s.headline, /your turn/i)
  assert.match(s.detail, /from the store|buy/i)
})

test("anyone else is told who has it and what they will do", () => {
  const r = req("IT_DECISION", [entry("IT_DECISION", "IT_MANAGER", "IT Manager", true)])
  const s = nextStep(r, { id: "u2", role: "DEPT_REVIEWER" })
  assert.equal(s.mine, false)
  assert.match(s.headline, /waiting for the IT Manager/i)
  assert.equal(s.holderRole, "IT_MANAGER")
})

test("a named holder is shown by name with their role", () => {
  const r = req("DEPT_REVIEW", [entry("DEPT_REVIEW", "DEPT_REVIEWER", "Karim Hossain", true, "k1")])
  const s = nextStep(r, { id: "u2", role: "EMPLOYEE" })
  assert.match(s.headline, /Karim Hossain/)
})

test("role-held stages with no button on this page are the holder's turn, with a link to where it's done", () => {
  const store = nextStep(req("AWAITING_DELIVERY", [entry("AWAITING_DELIVERY", "STORE", "Store", true)], NO, "PURCHASE"), { id: "s", role: "STORE" })
  assert.equal(store.mine, true)
  assert.equal(store.link?.href, "/receiving")
  const qc = nextStep(req("QC", [entry("QC", "QC", "QC/QA", true)], NO, "PURCHASE"), { id: "q", role: "QC" })
  assert.equal(qc.mine, true)
  assert.equal(qc.link?.href, "/qc")
})

test("finished requisitions have no next step holder", () => {
  for (const stage of ["CLOSED", "REJECTED", "CANCELLED"] as const) {
    const s = nextStep(req(stage, []), { id: "x", role: "IT_MANAGER" })
    assert.equal(s.mine, false)
    assert.equal(s.holderRole, null)
    assert.equal(s.then, null)
  }
})

test("the path skips the buying steps when the item came from the store", () => {
  const steps = pathSteps("AWAITING_HANDOVER", "FROM_STORE")
  const by = Object.fromEntries(steps.map((s) => [s.key, s.state]))
  assert.equal(by.request, "done")
  assert.equal(by.it, "done")
  assert.equal(by.quotes, "skipped")
  assert.equal(by.po, "skipped")
  assert.equal(by.delivery, "skipped")
  assert.equal(by.qc, "skipped")
  assert.equal(by.handover, "current")
  assert.equal(by.done, "todo")
})

test("the path marks quotations current for both quotation stages", () => {
  for (const stage of ["QUOTATION", "QUOTE_APPROVAL"] as const) {
    const by = Object.fromEntries(pathSteps(stage, "PURCHASE").map((s) => [s.key, s.state]))
    assert.equal(by.quotes, "current")
    assert.equal(by.po, "todo")
  }
})

test("a closed requisition shows every step it went through as done", () => {
  const by = Object.fromEntries(pathSteps("CLOSED", "PURCHASE").map((s) => [s.key, s.state]))
  assert.ok(Object.values(by).every((v) => v === "done"))
})

test("every waiting-item kind says what to do, falling back to the stage label", () => {
  assert.match(whatToDo("REQ_DEPT_REVIEW", "Department check"), /approve or reject/i)
  assert.match(whatToDo("QC_CHECK", "QC"), /inspect/i)
  assert.equal(whatToDo("SOMETHING_NEW", "Do the thing"), "Do the thing")
})

test("every role has a guide, and demo accounts cover the roles in the flow", () => {
  for (const role of ["EMPLOYEE", "DEPT_REVIEWER", "IT_MANAGER", "IT_OFFICER", "PROCUREMENT", "STORE", "QC", "FINANCE", "MANAGEMENT", "SYS_ADMIN"] as const) assert.ok(ROLE_GUIDE[role].does, role)
  assert.equal(demoAccountFor("IT_MANAGER")?.email, "demo@itmanager.com")
  assert.equal(demoAccountFor("DEPT_REVIEWER")?.email, "demo@reviewer.com")
  assert.equal(demoAccountFor("FINANCE"), undefined)
  assert.equal(new Set(DEMO_ACCOUNTS.map((a) => a.email)).size, DEMO_ACCOUNTS.length)
})

test("the requester is told what happens next for every status they can see", async () => {
  const { REQUESTER_NEXT } = await import("./guide")
  for (const s of ["DRAFT", "WITH_DEPARTMENT", "WITH_IT_MANAGER", "PROCESSING", "REJECTED", "CANCELLED", "COMPLETED"] as const) assert.ok(REQUESTER_NEXT[s], s)
  assert.match(REQUESTER_NEXT.PROCESSING, /notif/i)
})
