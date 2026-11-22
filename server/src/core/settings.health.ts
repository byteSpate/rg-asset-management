import prisma from "../config/prisma"
import { STAGE_CRITICAL_KEYS, type PermissionKey } from "./permissions"
import { holdersOf } from "./permissions.service"

export interface SettingsHealth {
  /** Stage-critical permissions nobody active holds: every requisition would stall there. */
  missingHolders: PermissionKey[]
  /** Active departments whose requisitions nobody could check. */
  departmentsWithoutReviewer: { id: string; name: string }[]
}

export async function settingsHealth(): Promise<SettingsHealth> {
  const missingHolders: PermissionKey[] = []
  for (const key of STAGE_CRITICAL_KEYS) {
    if ((await holdersOf(key)).length === 0) missingHolders.push(key)
  }
  const departmentsWithoutReviewer: { id: string; name: string }[] = []
  if ((await holdersOf("requisition.dept_review_any")).length === 0) {
    const departments = await prisma.department.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
    for (const d of departments) {
      if ((await holdersOf("requisition.dept_review", { departmentId: d.id })).length === 0) departmentsWithoutReviewer.push(d)
    }
  }
  return { missingHolders, departmentsWithoutReviewer }
}

const KEY_LABELS: Partial<Record<PermissionKey, string>> = {
  "requisition.it_decide": "approve or reject requisitions",
  "quotation.approve": "approve quotations",
  "po.approve": "approve Purchase Orders",
  "receiving.manage": "receive deliveries",
  "qc.inspect": "quality-check items",
  "assignment.manage": "hand over items",
}

export function healthMessages(h: SettingsHealth): string[] {
  return [
    ...h.missingHolders.map((k) => `No one can ${KEY_LABELS[k] ?? k}`),
    ...h.departmentsWithoutReviewer.map((d) => `No one can check requisitions from ${d.name}`),
  ]
}
