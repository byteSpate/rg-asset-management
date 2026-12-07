"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { use, useState } from "react"

import { PermissionMatrix } from "@/components/admin/permission-matrix"
import { UserFormDialog } from "@/components/admin/user-form-dialog"
import { Heading } from "@/components/ds/heading"
import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { ROLE_LABELS } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime } from "@/lib/dates"

export default function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const token = useToken()
  const [editing, setEditing] = useState(false)
  const user = useQuery({ queryKey: ["user", id], queryFn: () => api.user(token, id) })
  const u = user.data?.user
  if (user.isError) return <div className={CARD}><LoadError what="this user" onRetry={() => void user.refetch()} /></div>
  if (!u) return <div className={CARD}><LoadingRows rows={4} /></div>

  return (
    <>
      <PageHeader
        title={u.fullName}
        subtitle={`${u.idCode} · ${ROLE_LABELS[u.role]} · ${u.department.name}${u.isActive ? "" : " · Deactivated"}`}
        actions={<><Button variant="outline" nativeButton={false} render={<Link href="/admin/users" />}>Back</Button><Button onClick={() => setEditing(true)}>Edit</Button></>}
      />
      <dl className={`${CARD} mb-6 grid gap-4 p-4 text-sm sm:grid-cols-3`}>
        <div><dt className="text-xs text-ink-muted">Email</dt><dd>{u.email}</dd></div>
        <div><dt className="text-xs text-ink-muted">Phone</dt><dd>{u.phone ?? "—"}</dd></div>
        <div><dt className="text-xs text-ink-muted">Designation</dt><dd>{u.designation ?? "—"}</dd></div>
        <div><dt className="text-xs text-ink-muted">Invite</dt><dd>{u.inviteSentAt ? formatDateTime(u.inviteSentAt) : "Not sent"}</dd></div>
        <div><dt className="text-xs text-ink-muted">Last sign-in</dt><dd>{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</dd></div>
        <div><dt className="text-xs text-ink-muted">Created</dt><dd>{formatDateTime(u.createdAt)}</dd></div>
      </dl>
      <section className={CARD}>
        <Heading level="card" className="border-b border-line px-4 py-3">What {u.fullName.split(" ")[0]} can do</Heading>
        <PermissionMatrix user={u} />
      </section>
      {editing && <UserFormDialog open={editing} onOpenChange={setEditing} user={u} />}
    </>
  )
}
