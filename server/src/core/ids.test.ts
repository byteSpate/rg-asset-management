import { describe, expect, it, vi } from "vitest"

import { nextNumber } from "./ids"

/** A fake transaction: one counter per key, plus settings rows. */
function fakeTx(settings: Record<string, unknown> = {}) {
  const counters = new Map<string, number>()
  const upsert = vi.fn(async ({ where }: { where: { id: string } }) => {
    const value = (counters.get(where.id) ?? 0) + 1
    counters.set(where.id, value)
    return { id: where.id, value }
  })
  const findUnique = vi.fn(async ({ where }: { where: { key: string } }) =>
    where.key in settings ? { key: where.key, value: settings[where.key] } : null
  )
  return { tx: { idCounter: { upsert }, setting: { findUnique } } as never, upsert }
}

describe("nextNumber", () => {
  it("issues yearly REQ numbers keyed by the Dhaka year", async () => {
    const { tx, upsert } = fakeTx()
    expect(await nextNumber(tx, "REQ", new Date("2026-12-31T18:30:00Z"))).toBe("REQ-2027-0001")
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "REQ-2027" } }))
  })
  it("counts up within a series", async () => {
    const { tx } = fakeTx()
    const d = new Date("2026-06-01T00:00:00Z")
    await nextNumber(tx, "PO", d)
    expect(await nextNumber(tx, "PO", d)).toBe("PO-2026-0002")
  })
  it("issues GRN numbers yearly too", async () => {
    const { tx } = fakeTx()
    expect(await nextNumber(tx, "GRN", new Date("2026-06-01T00:00:00Z"))).toBe("GRN-2026-0001")
  })
  it("issues asset tags with the default prefix, 5 digits, no year", async () => {
    const { tx } = fakeTx()
    expect(await nextNumber(tx, "AST")).toBe("RG-AST-00001")
  })
  it("uses a configured asset tag prefix", async () => {
    const { tx } = fakeTx({ "format.assetTagPrefix": "RGX" })
    expect(await nextNumber(tx, "AST")).toBe("RGX-00001")
  })
  it("issues vendor and user codes", async () => {
    const { tx } = fakeTx()
    expect(await nextNumber(tx, "VEN")).toBe("V-0001")
    expect(await nextNumber(tx, "USR")).toBe("RG-U-0001")
  })
})
