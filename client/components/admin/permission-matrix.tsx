"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"

import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { UserDetail } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { PERMISSION_KEYS, PERMISSION_LABELS, type PermissionKey } from "@/lib/permissions"

const NEVER_FOR_EMPLOYEE: PermissionKey[] = ["price.view", "vendor.view"]

/**
 * Role default + per-user override for every permission (D-17).
 * Employees can never be given prices or vendors (SRS §6.5); the server
 * refuses it too — this only keeps the option out of reach.
 */
export function PermissionMatrix({ user }: { user: UserDetail }) {
  const token = useToken()
  const qc = useQueryClient()
  const save = useMutation({
    mutationFn: ({ key, granted }: { key: PermissionKey; granted: boolean | null }) => api.setPermission(token, user.id, key, granted),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["user", user.id] }),
    onError: toastError,
  })
  const override = new Map(user.overrides.map((o) => [o.key, o.granted]))
  const effective = new Set(user.effective)

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-sm">
        <thead className="text-left text-xs text-ink-muted"><tr>
          <th className="px-4 py-2 font-medium">Permission</th><th className="px-4 py-2 font-medium">Has it</th><th className="px-4 py-2 font-medium">Change</th>
        </tr></thead>
        <tbody>
          {PERMISSION_KEYS.map((key) => {
            const current = override.has(key) ? (override.get(key) ? "grant" : "remove") : "default"
            const locked = user.role === "EMPLOYEE" && NEVER_FOR_EMPLOYEE.includes(key)
            return (
              <tr key={key} className="border-t border-line">
                <td className="px-4 py-2">{PERMISSION_LABELS[key]}{locked && <div className="text-xs text-ink-muted">Employees can never have this.</div>}</td>
                <td className="px-4 py-2">{effective.has(key) ? <span className="font-medium text-success">Yes</span> : <span className="text-ink-muted">No</span>}</td>
                <td className="px-4 py-2">
                  <select
                    aria-label={`Change ${PERMISSION_LABELS[key]}`}
                    className="h-11 rounded-md border border-line bg-surface px-2 text-sm disabled:opacity-60 md:h-8"
                    value={current}
                    disabled={save.isPending}
                    onChange={(e) => {
                      const v = e.target.value
                      save.mutate({ key, granted: v === "default" ? null : v === "grant" })
                    }}
                  >
                    <option value="default">Role default</option>
                    <option value="grant" disabled={locked}>Grant</option>
                    <option value="remove">Remove</option>
                  </select>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
