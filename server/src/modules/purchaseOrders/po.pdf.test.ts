import { describe, expect, it } from "vitest"

import { formatBdt, renderPoHtml, type PoForPdf } from "./po.pdf"

const po = (over: Partial<PoForPdf> = {}): PoForPdf => ({
  poNo: "PO-2026-0003", createdAt: "2026-11-24T04:00:00.000Z", approvedAt: "2026-11-24T06:00:00.000Z", approvedByName: "Tanvir Rahman",
  requisitionRef: "REQ-2026-0001",
  vendor: { name: "Star Tech", code: "V-0001", email: "sales@star.test", address: "Multiplan Centre, Dhaka", contactPerson: "Rafiq" },
  lines: [{ description: "Laptop: 14 inch, 16 GB", quantity: 2, unitPrice: "62500.00", lineTotal: "125000.00" }],
  subtotal: "125000.00", otherCharges: "500.00", total: "125500.00",
  deliveryAddress: "Rising Group, IT Store, Dhaka", terms: "Delivery within 7 days",
  ...over,
})

describe("formatBdt (D-12)", () => {
  it("uses Bangladeshi grouping and two decimals", () => {
    expect(formatBdt("125000")).toBe("৳ 1,25,000.00")
    expect(formatBdt("99.5")).toBe("৳ 99.50")
    expect(formatBdt("12345678.9")).toBe("৳ 1,23,45,678.90")
  })
})

describe("renderPoHtml (template v1)", () => {
  it("prints the PO number, vendor, lines, totals in BDT, delivery address and approval", () => {
    const html = renderPoHtml(po())
    for (const s of ["PO-2026-0003", "Star Tech", "V-0001", "৳ 1,25,000.00", "৳ 500.00", "৳ 1,25,500.00", "Rising Group, IT Store, Dhaka", "Approved by Tanvir Rahman", "REQ-2026-0001", "Delivery within 7 days"]) {
      expect(html).toContain(s)
    }
  })
  it("escapes typed text", () => {
    expect(renderPoHtml(po({ terms: "<img src=x onerror=1>" }))).not.toContain("<img src=x")
  })
})
