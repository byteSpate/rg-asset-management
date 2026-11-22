import { test } from "node:test";
import assert from "node:assert/strict";
import { toCards } from "./layout-helpers";

test("toCards turns a row into labelled pairs, in column order", () => {
  const cols = [
    { key: "account", label: "Account" },
    { key: "debit", label: "Debit" },
    { key: "credit", label: "Credit" },
  ];
  assert.deepEqual(toCards(cols, { account: "Cash", debit: "10.00", credit: "" }), [
    { label: "Account", value: "Cash" },
    { label: "Debit", value: "10.00" },
  ]);
});
