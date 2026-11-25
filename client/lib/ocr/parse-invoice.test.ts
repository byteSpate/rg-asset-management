import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { parseInvoiceText } from "./parse-invoice"

const DHAKA_SHOP = `STAR TECH & ENGINEERING LTD.
Multiplan Center, Elephant Road, Dhaka-1205
Phone: 09678-002003
INVOICE
Invoice No: STI-2026-10457          Date: 24/11/2026
Customer: Rising Group
SL  Description                     Qty   Unit Price     Amount
1   Dell Latitude 5440 Core i5      2     62,500.00      1,25,000.00
    S/N: 7HQ2XK3, 8JR4YL1
                                    Sub Total           1,25,000.00
                                    VAT 0%                     0.00
                                    Grand Total   BDT  1,25,000.00
In words: One lakh twenty five thousand taka only`

const TK_SLASH = `RYANS COMPUTERS LIMITED
Bill No. : RCL/B2B/88231
Date : 03-11-2026
Item: HP LaserJet Pro M404dn  x1
Serial: VNB3K12345
Net Payable: Tk. 38,500/-`

const SERIAL_COLUMN = `Global Brand PLC
Inv No 55120   Date 2 Nov 2026
Model            Serial No
Dell P2422H      CN0ABC123
Dell P2422H      CN0ABC124
Dell P2422H      CN0ABC123
Total ৳ 54,000.00`

describe("parseInvoiceText", () => {
  it("reads a typical Dhaka computer shop invoice", () => {
    assert.deepEqual(parseInvoiceText(DHAKA_SHOP, { quantity: 2 }), { invoiceNo: "STI-2026-10457", invoiceDate: "2026-11-24", total: 125000, serials: ["7HQ2XK3", "8JR4YL1"] })
  })
  it("reads Tk. amounts with /- and bill numbers", () => {
    assert.deepEqual(parseInvoiceText(TK_SLASH, { quantity: 1 }), { invoiceNo: "RCL/B2B/88231", invoiceDate: "2026-11-03", total: 38500, serials: ["VNB3K12345"] })
  })
  it("reads serials in a column, de-duplicated and capped at the quantity", () => {
    const r = parseInvoiceText(SERIAL_COLUMN, { quantity: 2 })
    assert.equal(r.invoiceNo, "55120")
    assert.equal(r.invoiceDate, "2026-11-02")
    assert.equal(r.total, 54000)
    assert.deepEqual(r.serials, ["CN0ABC123", "CN0ABC124"])
  })
  it("gives nothing for garbage", () => {
    assert.deepEqual(parseInvoiceText("@@ ~~ lorem ipsum ##\n%%%", { quantity: 3 }), { serials: [] })
  })
  it("ignores an impossible date", () => {
    assert.equal(parseInvoiceText("Date: 31/02/2026", { quantity: 1 }).invoiceDate, undefined)
  })
})
