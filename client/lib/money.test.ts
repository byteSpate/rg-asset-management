import assert from "node:assert/strict"
import test from "node:test"

import { cheapest, formatBdt } from "./money"

test("formatBdt uses BDT with Bangladeshi grouping (D-12), never splitting the sign from the number", () => {
  assert.equal(formatBdt(125000), "৳\u00a01,25,000.00")
  assert.equal(formatBdt("99.5"), "৳\u00a099.50")
  assert.equal(formatBdt("12345678.9"), "৳\u00a01,23,45,678.90")
})

test("cheapest matches the server: lowest total, earlier wins a tie", () => {
  assert.equal(cheapest([{ id: "a", totalPrice: "300", createdAt: "1" }, { id: "b", totalPrice: "200", createdAt: "2" }]), "b")
  assert.equal(cheapest([{ id: "late", totalPrice: "200", createdAt: "2" }, { id: "early", totalPrice: "200", createdAt: "1" }]), "early")
  assert.equal(cheapest([{ id: "x", createdAt: "1" }]), null)
})
