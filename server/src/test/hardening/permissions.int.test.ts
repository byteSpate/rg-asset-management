import request from "supertest"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import app from "../../app"
import prisma from "../../config/prisma"
import { ROLE_DEFAULTS, type PermissionKey } from "../../core/permissions"
import type { Role } from "../../generated/prisma/enums"
import { signAccessToken } from "../../modules/auth/auth.utils"
import { resetDb } from "../db"
import { makeDepartment, makeUser } from "../factories"

/** [method, path, any-of keys]: every permission-guarded route (02 §5). Ids are fake: the guard runs before the lookup. */
const ROUTES: ["get" | "post" | "patch" | "put", string, PermissionKey[]][] = [
  ["post", "/api/requisitions", ["requisition.create"]],
  ["post", "/api/requisitions/x/submit", ["requisition.create"]],
  ["post", "/api/requisitions/x/it-decision", ["requisition.it_decide"]],
  ["get", "/api/requisitions/available-assets?categoryId=x", ["requisition.it_decide"]],
  ["get", "/api/requisitions/tracking", ["requisition.view_all"]],
  ["post", "/api/requisitions/x/quotations", ["quotation.manage"]],
  ["post", "/api/requisitions/x/quotations/submit", ["quotation.manage"]],
  ["post", "/api/requisitions/x/quotation-decision", ["quotation.approve"]],
  ["patch", "/api/quotations/x", ["quotation.manage"]],
  ["post", "/api/quotations/x/select", ["quotation.manage"]],
  ["get", "/api/quotations/x/attachment-url", ["price.view"]],
  // The PO register is for PO staff and view-all roles (all of whom hold price.view); the Store works from Receiving.
  ["get", "/api/purchase-orders", ["po.manage", "po.approve", "requisition.view_all"]],
  ["patch", "/api/purchase-orders/x", ["po.manage"]],
  ["post", "/api/purchase-orders/x/submit", ["po.manage"]],
  ["post", "/api/purchase-orders/x/decision", ["po.approve"]],
  ["post", "/api/purchase-orders/x/resend", ["po.manage"]],
  ["post", "/api/purchase-orders/x/reopen-quotes", ["po.manage"]],
  ["get", "/api/purchase-orders/x/pdf", ["price.view"]],
  ["get", "/api/vendors", ["vendor.view"]],
  ["get", "/api/vendors/export", ["vendor.view"]],
  ["post", "/api/vendors", ["vendor.manage"]],
  ["patch", "/api/vendors/x", ["vendor.manage"]],
  ["get", "/api/receiving", ["receiving.manage"]],
  ["post", "/api/receiving/po/x", ["receiving.manage"]],
  ["get", "/api/qc", ["qc.inspect"]],
  ["post", "/api/qc/units/x", ["qc.inspect"]],
  ["get", "/api/assets", ["asset.view_all"]],
  ["post", "/api/assets/x/useful-life", ["asset.useful_life"]],
  ["post", "/api/assets/x/retire", ["asset.retire"]],
  ["post", "/api/assets/x/correct", ["asset.manage"]],
  ["post", "/api/assets/x/recheck-request", ["asset.manage"]],
  ["post", "/api/assets/x/recheck", ["qc.inspect"]],
  ["post", "/api/assets/x/check", ["assignment.manage"]],
  ["post", "/api/requisitions/x/handover", ["assignment.manage"]],
  ["post", "/api/assets/x/return", ["assignment.manage"]],
  ["post", "/api/assets/x/assign", ["assignment.manage"]],
  ["post", "/api/assets/x/correct-handover", ["assignment.manage"]],
  ["get", "/api/users/directory?q=ab", ["assignment.manage", "user.manage"]],
  ["get", "/api/reports/register", ["report.view"]],
  ["get", "/api/dashboard/charts", ["report.view"]],
  ["post", "/api/categories", ["category.manage"]],
  ["patch", "/api/categories/x", ["category.manage"]],
  ["post", "/api/users", ["user.manage"]],
  ["patch", "/api/users/x", ["user.manage"]],
  ["get", "/api/settings", ["settings.manage"]],
  ["post", "/api/golive/items/preview", ["import.run"]],
  ["post", "/api/golive/vendors/commit", ["import.run"]],
  ["post", "/api/golive/vendors/preview", ["import.run"]],
  ["post", "/api/golive/items/commit", ["import.run"]],
  ["put", "/api/settings/tracking.stuckDays", ["settings.manage"]],
  ["post", "/api/departments", ["user.manage"]],
  ["patch", "/api/departments/x", ["user.manage"]],
  ["post", "/api/quotations/x/attachment", ["quotation.manage"]],
  // Checked in the service before the lookup, so a fake id still shows the guard.
  ["post", "/api/purchase-orders/x/send", ["po.manage", "po.approve"]],
  ["post", "/api/users/x/deactivate", ["user.manage"]],
  ["post", "/api/users/x/reactivate", ["user.manage"]],
  ["post", "/api/users/x/resend-invite", ["user.manage"]],
  ["put", "/api/users/x/permissions/price.view", ["user.manage"]],
  ["post", "/api/users/import/preview", ["user.manage"]],
  ["post", "/api/users/import/commit", ["user.manage"]],
  ["post", "/api/users/invites/send-pending", ["user.manage"]],
]

const ROLES = Object.keys(ROLE_DEFAULTS) as Role[]
const tokens = new Map<Role, string>()

beforeAll(async () => {
  await resetDb()
  const d = await makeDepartment()
  for (const role of ROLES) {
    const u = await makeUser({ role, departmentId: d.id })
    tokens.set(role, signAccessToken({ sub: u.id, role, departmentId: d.id, email: u.email, mustChangePassword: false }))
  }
})
afterAll(() => prisma.$disconnect())

describe("permission sweep: every role × every guarded route", () => {
  for (const role of ROLES) {
    it(role, async () => {
      const wrong: string[] = []
      for (const [method, path, keys] of ROUTES) {
        const allowed = keys.some((k) => ROLE_DEFAULTS[role].includes(k))
        const res = await request(app)[method](path).set("Authorization", `Bearer ${tokens.get(role)}`).send({})
        if (allowed === (res.status === 403)) wrong.push(`${method.toUpperCase()} ${path} → ${res.status} (expected ${allowed ? "not 403" : "403"})`)
      }
      expect(wrong).toEqual([])
    }, 60_000)
  }
})
