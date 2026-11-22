import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import prisma from "../src/config/prisma"
import { resetDb } from "../src/test/db"
import { main } from "./seed"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("seed", () => {
  it("creates departments and one admin, and a second run creates nothing new", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {})
    await main()
    await main()
    expect(await prisma.department.count()).toBe(2)
    const admins = await prisma.user.findMany({ where: { role: "SYS_ADMIN" } })
    expect(admins).toHaveLength(1)
    expect(admins[0]!.mustChangePassword).toBe(true)
    expect(log.mock.calls.flat().join("\n")).toContain("admin exists")
    log.mockRestore()
  })
})
