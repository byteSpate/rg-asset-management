import { can, type PermissionKey } from "./permissions"

export type ReportKey = "register" | "holders" | "ageing" | "warranty" | "useful-life" | "purchases" | "qc" | "pilot"
export type FilterKey = "status" | "categoryId" | "departmentId" | "days" | "from" | "to"

export interface ReportDef {
  key: ReportKey
  title: string
  description: string
  filters: FilterKey[]
  needs: PermissionKey[]
}

/** The 8 reports of 01 §8; the 7th (item history) prints from each item's page. */
export const REPORTS: ReportDef[] = [
  { key: "register", title: "Asset register", description: "Every item, its status and who holds it.", filters: ["status", "categoryId", "departmentId"], needs: ["report.view"] },
  { key: "holders", title: "Who has what", description: "Items with each person, by department.", filters: ["departmentId"], needs: ["report.view"] },
  { key: "ageing", title: "Tracking and ageing", description: "Open requisitions, longest wait first.", filters: [], needs: ["report.view"] },
  { key: "warranty", title: "Warranty expiring", description: "Warranties ending in the next 30, 60 or 90 days.", filters: ["days"], needs: ["report.view"] },
  { key: "useful-life", title: "Useful life ending", description: "Items reaching the end of their useful life.", filters: ["days"], needs: ["report.view"] },
  { key: "purchases", title: "Purchases by vendor", description: "What was ordered from each vendor (BDT).", filters: ["from", "to"], needs: ["report.view", "report.purchase", "price.view"] },
  { key: "qc", title: "QC results by vendor", description: "First-inspection passes and fails.", filters: ["from", "to"], needs: ["report.view"] },
  { key: "pilot", title: "Pilot measures", description: "How the pilot is doing against its targets.", filters: ["from", "to"], needs: ["report.view"] },
]

export function visibleReports(perms: ReadonlySet<PermissionKey>): ReportDef[] {
  return REPORTS.filter((r) => r.needs.every((k) => can(perms, k)))
}

export function reportQuery(filters: Partial<Record<FilterKey, string | number | undefined>>, format: "json" | "xlsx" | "pdf"): string {
  const q = new URLSearchParams({ format })
  for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== "") q.set(k, String(v))
  return q.toString()
}
