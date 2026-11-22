"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { toast } from "sonner"

import { UserFormDialog } from "@/components/admin/user-form-dialog"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { ApiError } from "@/lib/api/client"
import { toastError } from "@/lib/api/errors"
import { ROLE_LABELS, ROLES, type UserAccount } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { PERMISSION_LABELS, type PermissionKey } from "@/lib/permissions"
import { useUsersFilterStore } from "@/lib/stores/users-filter-store"

function UsersPageInner() {
  const token = useToken()
  const qc = useQueryClient()
  const router = useRouter()
  const params = useSearchParams()
  const f = useUsersFilterStore()
  const [editing, setEditing] = useState<UserAccount | null>(null)
  const [creating, setCreating] = useState(params.get("new") === "1")
  const filter = { q: f.q, departmentId: f.departmentId, role: f.role, active: f.active }
  const { data } = useQuery({ queryKey: ["users", filter], queryFn: () => api.users(token, filter) })
  const { data: deps } = useQuery({ queryKey: ["departments"], queryFn: () => api.departments(token) })
  const refresh = () => void qc.invalidateQueries({ queryKey: ["users"] })

  const deactivate = useMutation({
    mutationFn: (id: string) => api.deactivate(token, id),
    onSuccess: () => { toast.success("Deactivated"); refresh() },
    onError: (err) => {
      const blockers = err instanceof ApiError ? (err.details?.blockers as { key: PermissionKey }[] | undefined) : undefined
      if (blockers?.length) toast.error(`Give these to someone else first: ${blockers.map((b) => PERMISSION_LABELS[b.key]).join("; ")}`)
      else toastError(err)
    },
  })
  const reactivate = useMutation({ mutationFn: (id: string) => api.reactivate(token, id), onSuccess: refresh, onError: toastError })
  const resend = useMutation({ mutationFn: (id: string) => api.resendInvite(token, id), onSuccess: () => toast.success("Invite sent"), onError: toastError })

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Everyone who can sign in, with their role and department."
        actions={<>
          <Button variant="outline" nativeButton={false} render={<Link href="/admin/users/import" />}>Import from Excel</Button>
          <Button onClick={() => setCreating(true)}>New user</Button>
        </>}
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-4">
        <input aria-label="Search" placeholder="Search name, email or ID Code" className={FIELD} value={f.q} onChange={(e) => f.set({ q: e.target.value })} />
        <select aria-label="Department" className={FIELD} value={f.departmentId} onChange={(e) => f.set({ departmentId: e.target.value })}>
          <option value="">All departments</option>{deps?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select aria-label="Role" className={FIELD} value={f.role} onChange={(e) => f.set({ role: e.target.value as never })}>
          <option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
        <select aria-label="Status" className={FIELD} value={f.active} onChange={(e) => f.set({ active: e.target.value as never })}>
          <option value="true">Active</option><option value="false">Deactivated</option><option value="">All</option>
        </select>
      </div>
      <div className={`${CARD} overflow-x-auto`}>
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="text-left text-xs text-ink-muted"><tr>
            <th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">ID Code</th><th className="px-4 py-2 font-medium">Role</th><th className="px-4 py-2 font-medium">Department</th><th className="px-4 py-2 font-medium">Invite</th><th className="px-4 py-2" />
          </tr></thead>
          <tbody>
            {data?.users.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-muted">No users match.</td></tr>}
            {data?.users.map((u) => (
              <tr key={u.id} className="border-t border-line">
                <td className="px-4 py-2.5"><button type="button" onClick={() => router.push(`/admin/users/${u.id}`)} className="text-left font-medium text-ink hover:underline">{u.fullName}</button><div className="text-xs text-ink-muted">{u.email}</div></td>
                <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{u.idCode}</td>
                <td className="px-4 py-2.5">{ROLE_LABELS[u.role]}</td>
                <td className="px-4 py-2.5">{u.department.name}</td>
                <td className="px-4 py-2.5 text-xs text-ink-muted">{u.inviteSentAt ? (u.lastLoginAt ? "Signed in" : "Sent") : "Not sent"}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(u)}>Edit</Button>
                  {u.isActive && !u.lastLoginAt && <Button size="sm" variant="ghost" onClick={() => resend.mutate(u.id)}>Resend invite</Button>}
                  {u.isActive
                    ? <Button size="sm" variant="ghost" onClick={() => confirm(`Deactivate ${u.fullName}? They will be signed out.`) && deactivate.mutate(u.id)}>Deactivate</Button>
                    : <Button size="sm" variant="ghost" onClick={() => reactivate.mutate(u.id)}>Reactivate</Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {creating && <UserFormDialog open={creating} onOpenChange={setCreating} />}
      {editing && <UserFormDialog key={editing.id} open={!!editing} onOpenChange={(v) => !v && setEditing(null)} user={editing} />}
    </>
  )
}

export default function UsersPage() {
  return <Suspense><UsersPageInner /></Suspense>
}
