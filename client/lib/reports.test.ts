import assert from "node:assert/strict"
import test from "node:test"

import type { PermissionKey } from "./permissions"
import { reportQuery, visibleReports } from "./reports"

const p = (...k: PermissionKey[]) => new Set<PermissionKey>(k)

test("purchases needs report.purchase and price.view; others need report.view", () => {
  assert.deepEqual(visibleReports(p("report.view")).map((r) => r.key), ["register", "holders", "ageing", "warranty", "useful-life", "qc", "pilot"])
  assert.ok(visibleReports(p("report.view", "report.purchase", "price.view")).some((r) => r.key === "purchases"))
  assert.deepEqual(visibleReports(p("requisition.create")), [])
})

test("reportQuery keeps only set filters", () => {
  assert.equal(reportQuery({ status: "IN_USE", days: undefined, from: "" }, "xlsx"), "format=xlsx&status=IN_USE")
})
