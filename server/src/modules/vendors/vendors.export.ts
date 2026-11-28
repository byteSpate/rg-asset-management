import type { ReportTable } from "../reports/reports.service"
import type { VendorView } from "./vendors.service"

/** The vendor list as a table for the shared Excel writer (Vendors → Download). */
export function vendorsTable(vendors: VendorView[]): ReportTable {
  return {
    key: "vendors",
    title: "Vendors",
    subtitle: `${vendors.length} vendor${vendors.length === 1 ? "" : "s"}`,
    columns: [
      { key: "code", label: "Code", kind: "text" },
      { key: "name", label: "Name", kind: "text" },
      { key: "contactPerson", label: "Contact person", kind: "text" },
      { key: "email", label: "Email", kind: "text" },
      { key: "phone", label: "Phone", kind: "text" },
      { key: "address", label: "Address", kind: "text" },
      { key: "tradeLicenseNo", label: "Trade licence", kind: "text" },
      { key: "binVat", label: "BIN / VAT", kind: "text" },
      { key: "status", label: "Status", kind: "text" },
    ],
    rows: vendors.map((v) => ({
      code: v.code, name: v.name, contactPerson: v.contactPerson, email: v.email, phone: v.phone, address: v.address,
      tradeLicenseNo: v.tradeLicenseNo, binVat: v.binVat, status: v.isActive ? "Active" : "Inactive",
    })),
  }
}
