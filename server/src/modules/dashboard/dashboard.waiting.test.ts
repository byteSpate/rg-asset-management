import { beforeEach, describe, expect, it, vi } from "vitest"

import { __resetProvidersForTests, collectWaiting, registerWaitingProvider } from "./dashboard.waiting"

const access = { isActive: true, role: "SYS_ADMIN" as const, departmentId: "d", permissions: new Set<never>() }
const item = (refNo: string, since: string) => ({ kind: "K", refNo, title: refNo, stageLabel: "S", since, href: "/" })

beforeEach(() => __resetProvidersForTests())

describe("collectWaiting", () => {
  it("merges providers and sorts oldest first", async () => {
    registerWaitingProvider(async () => [item("B", "2026-11-20T00:00:00Z")])
    registerWaitingProvider(async () => [item("A", "2026-11-18T00:00:00Z"), item("C", "2026-11-21T00:00:00Z")])
    expect((await collectWaiting({ userId: "u", access })).map((i) => i.refNo)).toEqual(["A", "B", "C"])
  })
  it("a provider that throws does not break the others", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {})
    registerWaitingProvider(async () => {
      throw new Error("boom")
    })
    registerWaitingProvider(async () => [item("OK", "2026-11-20T00:00:00Z")])
    expect((await collectWaiting({ userId: "u", access })).map((i) => i.refNo)).toEqual(["OK"])
    expect(err).toHaveBeenCalled()
    err.mockRestore()
  })
})
