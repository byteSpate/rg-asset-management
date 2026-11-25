import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeUser } from "../../test/factories"
import { sentWorld } from "../../test/buying"
import { dashboardCharts } from "./charts"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("dashboard charts", () => {
  it("purchases by vendor only with price.view; days per stage always", async () => {
    const w = await sentWorld(1)
    const fin = await makeUser({ role: "FINANCE", departmentId: w.qc.departmentId })
    const forItm = await dashboardCharts(w.itm.id)
    expect(forItm.purchasesByVendor).toEqual([{ vendor: "Star Tech", total: 62500 }])
    expect(forItm.daysPerStage.map((d) => d.stage)).toContain("Department check")
    const forFin = await dashboardCharts(fin.id)
    expect(forFin.purchasesByVendor).toBeUndefined()
    await expect(dashboardCharts(w.emp.id)).rejects.toMatchObject({ statusCode: 403 })
  })
})
