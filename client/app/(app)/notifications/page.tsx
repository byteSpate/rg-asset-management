"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"

import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime } from "@/lib/dates"
import { cn } from "@/lib/utils"

export default function NotificationsPage() {
  const token = useToken()
  const qc = useQueryClient()
  const notes = useQuery({ queryKey: ["notifications"], queryFn: () => api.notifications(token) })
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["notifications"] })
    void qc.invalidateQueries({ queryKey: ["unread-count"] })
  }
  const readAll = useMutation({ mutationFn: () => api.markAllRead(token), onSuccess: refresh, onError: toastError })
  const readOne = useMutation({ mutationFn: (id: string) => api.markRead(token, id), onSuccess: refresh, onError: toastError })
  const list = notes.data?.notifications ?? []
  const unread = list.filter((n) => !n.readAt).length

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle={notes.isSuccess && list.length > 0 ? (unread ? `${unread} unread` : "All read") : undefined}
        actions={unread > 0 ? <Button variant="outline" onClick={() => readAll.mutate()} disabled={readAll.isPending}>Mark all as read</Button> : undefined}
      />
      <div className={CARD}>
        {notes.isPending ? <LoadingRows /> : notes.isError ? <LoadError what="your notifications" onRetry={() => void notes.refetch()} /> : list.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">No notifications yet. You will see one here when something needs you.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((n) => (
              <li key={n.id} className={cn("flex items-start gap-3 px-4 py-3", !n.readAt && "bg-surface-subtle")}>
                <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-info")} />
                <div className="min-w-0 flex-1">
                  {/* Unread is said in words and weight, not only by the dot's colour (audit P1). */}
                  {!n.readAt && <span className="sr-only">Unread: </span>}
                  {n.link
                    ? <Link href={n.link} onClick={() => !n.readAt && readOne.mutate(n.id)} className={cn("text-ink hover:underline", n.readAt ? "font-normal" : "font-semibold")}>{n.title}</Link>
                    : <span className={cn("text-ink", n.readAt ? "font-normal" : "font-semibold")}>{n.title}</span>}
                  {n.body && <p className="text-sm text-ink-muted">{n.body}</p>}
                  <p className="text-xs text-ink-muted">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.readAt && <Button size="sm" variant="ghost" onClick={() => readOne.mutate(n.id)}>Mark read</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
