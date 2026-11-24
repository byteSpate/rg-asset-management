"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"
import { toast } from "sonner"

import { UserFormDialog } from "@/components/admin/user-form-dialog"
import { ConfirmDialog } from "@/components/shell/confirm-dialog"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { inviteStatus } from "@/lib/admin"
import { api } from "@/lib/api/app"
import { ApiError } from "@/lib/api/client"
import { toastError } from "@/lib/api/errors"
import { ROLE_LABELS, ROLES, type UserAccount } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { PERMISSION_LABELS, type PermissionKey } from "@/lib/permissions"
import { useUsersFilterStore } from "@/lib/stores/users-filter-store"
import { useDebounced } from "@/lib/use-debounced"

function UsersPageInner() {
  const token = useToken()
  const qc = useQueryClient()
  const params = useSearchParams()
  const f = useUsersFilterStore()
  const [editing, setEditing] = useState<UserAccount | null>(null)
  const [creating, setCreating] = useState(params.get("new") === "1")
  const [confirming, setConfirming] = useState<UserAccount | null>(null)
  const q = useDebounced(f.q, 250)
  const filter = { q, departmentId: f.departmentId, role: f.role, active: f.active }
  const users = useQuery({ queryKey: ["users", filter], queryFn: () => api.users(token, filter), placeholderData: (prev) => prev })
  const { data: deps } = useQuery({ queryKey: ["departments"], queryFn: () => api.departments(token) })
  const refresh = () => void qc.invalidateQueries({ queryKey: ["users"] })

  const deactivate = useMutation({
    mutationFn: (id: string) => api.deactivate(token, id),
    onSuccess: () => { toast.success("Deactivated"); setConfirming(null); refresh() },
    onError: (err) => {
      setConfirming(null)
      const blockers = err instanceof ApiError ? (err.details?.blockers as { key: PermissionKey }[] | undefined) : undefined
      if (blockers?.length) toast.error(`Give these to someone else first: ${blockers.map((b) => PERMISSION_LABELS[b.key]).join("; ")}`)
      else toastError(err)
    },
  })
  const reactivate = useMutation({ mutationFn: (id: string) => api.reactivate(token, id), onSuccess: () => { toast.success("Reactivated"); refresh() }, onError: toastError })
  const resend = useMutation({ mutationFn: (id: string) => api.resendInvite(token, id), onSuccess: () => toast.success("Invite sent"), onError: toastError })

  const actions = (u: UserAccount) => (
    <>
      <Button size="sm" variant="ghost" onClick={() => setEditing(u)}>Edit</Button>
      {u.isActive && !u.lastLoginAt && <Button size="sm" variant="ghost" onClick={() => resend.mutate(u.id)}>Resend invite</Button>}
      {u.isActive
        ? <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" onClick={() => setConfirming(u)}>Deactivate</Button>
        : <Button size="sm" variant="ghost" onClick={() => reactivate.mutate(u.id)}>Reactivate</Button>}
    </>
  )
  const list = users.data?.users ?? []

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
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input type="search" aria-label="Search users" placeholder="Search users" className={FIELD} value={f.q} onChange={(e) => f.set({ q: e.target.value })} />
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
      <div className={CARD}>
        {users.isPending ? <LoadingRows /> : users.isError ? <LoadError what="the user list" onRetry={() => void users.refetch()} /> : list.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">No users match. Change the search or filters.</p>
        ) : (
          <>
            {/* Phones: one card per person, so the buttons stay on screen (audit P1). */}
            <ul className="divide-y divide-line sm:hidden">
              {list.map((u) => (
                <li key={u.id} className="px-4 py-3">
                  <Link href={`/admin/users/${u.id}`} className="inline-flex min-h-11 flex-col justify-center font-medium text-ink hover:underline">
                    {u.fullName}<span className="text-xs font-normal text-ink-muted">{u.email}</span>
                  </Link>
                  <p className="text-xs text-ink-muted">{u.idCode} · {ROLE_LABELS[u.role]} · {u.department.name} · {inviteStatus(u)}</p>
                  <div className="-ml-2.5 mt-1 flex flex-wrap">{actions(u)}</div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[44rem] text-sm">
                <thead className="text-left text-xs text-ink-muted"><tr>
                  <th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">ID Code</th><th className="px-4 py-2 font-medium">Role</th><th className="px-4 py-2 font-medium">Department</th><th className="px-4 py-2 font-medium">Invite</th><th className="px-4 py-2"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody>
                  {list.map((u) => (
                    <tr key={u.id} className="border-t border-line">
                      <td className="px-4 py-2.5"><Link href={`/admin/users/${u.id}`} className="font-medium text-ink hover:underline">{u.fullName}</Link><div className="text-xs text-ink-muted">{u.email}</div></td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">{u.idCode}</td>
                      <td className="px-4 py-2.5">{ROLE_LABELS[u.role]}</td>
                      <td className="px-4 py-2.5">{u.department.name}</td>
                      <td className="px-4 py-2.5 text-xs whitespace-nowrap text-ink-muted">{inviteStatus(u)}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">{actions(u)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(v) => !v && setConfirming(null)}
        title={`Deactivate ${confirming?.fullName ?? ""}?`}
        description="They are signed out and can no longer sign in. Their history stays. You can reactivate them later."
        confirmLabel="Deactivate"
        pending={deactivate.isPending}
        onConfirm={() => confirming && deactivate.mutate(confirming.id)}
      />
      {creating && <UserFormDialog open={creating} onOpenChange={setCreating} />}
      {editing && <UserFormDialog key={editing.id} open={!!editing} onOpenChange={(v) => !v && setEditing(null)} user={editing} />}
    </>
  )
}

export default function UsersPage() {
  return <Suspense><UsersPageInner /></Suspense>
}
