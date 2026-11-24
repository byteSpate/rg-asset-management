import { describe, expect, it } from "vitest"

import { renderRequisitionLetter } from "./requisition.letter"
import type { LetterSource } from "./requisition.serialize"

const view = (over: Partial<LetterSource> = {}): LetterSource => ({
  refNo: "REQ-2026-0007", submittedAt: "2026-11-24T04:00:00.000Z",
  quantity: 2, specification: "14 inch laptop, 16 GB RAM", purpose: "Two new sales staff", urgency: "URGENT",
  neededBy: "2026-12-10", replacesAssetTag: null,
  requester: { fullName: "Nusrat Jahan", idCode: "RG-1042", designation: "Sales Executive" },
  department: { name: "Sales" }, category: { name: "Laptop" },
  trail: [
    { step: "DEPT_REVIEW", decision: "APPROVED", by: "Karim Hossain", at: "2026-11-24T06:00:00.000Z" },
    { step: "IT_DECISION", decision: null, by: null, at: null },
  ],
  ...over,
})

describe("renderRequisitionLetter", () => {
  it("is addressed to the IT Manager with the reference, subject, body and the requester's name block", () => {
    const html = renderRequisitionLetter(view())
    expect(html).toContain("REQ-2026-0007")
    expect(html).toContain("24 Nov 2026")
    expect(html).toContain("To: IT Manager")
    expect(html).toContain("Requisition for Laptop ×2")
    expect(html).toContain("Nusrat Jahan")
    expect(html).toContain("RG-1042")
    expect(html).toContain("Sales Executive")
    expect(html).toContain("Urgent")
    expect(html).toContain("10 Dec 2026")
  })

  it("shows the approval trail with names and dates", () => {
    const html = renderRequisitionLetter(view())
    expect(html).toContain("Department check")
    expect(html).toContain("Karim Hossain")
    expect(html).toContain("IT decision")
  })

  it("escapes what people typed", () => {
    const html = renderRequisitionLetter(view({ specification: '<script>alert("x")</script>' }))
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;")
  })
})
