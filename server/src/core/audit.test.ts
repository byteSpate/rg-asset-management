import { describe, expect, it, vi } from "vitest"

import { writeAudit } from "./audit"

describe("writeAudit", () => {
  it("writes one AuditLog row with nulls for missing actor and note", async () => {
    const create = vi.fn(async (args: unknown) => args)
    await writeAudit({ auditLog: { create } } as never, { entity: "SETTING", entityId: "tracking.stuckDays", action: "UPDATE", after: { value: 4 } })
    expect(create).toHaveBeenCalledWith({
      data: { entity: "SETTING", entityId: "tracking.stuckDays", action: "UPDATE", changedBy: null, before: undefined, after: { value: 4 }, note: null },
    })
  })
})
