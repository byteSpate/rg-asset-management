"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"

import { CARD, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"
import { formatDate } from "@/lib/dates"
import { cn } from "@/lib/utils"

export default function NotificationsPage() {
  const token = useToken()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: () => api.notifications(token) })
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["notifications"] })
    void qc.invalidateQueries({ queryKey: ["unread-count"] })
  }
  const readAll = useMutation({ mutationFn: () => api.markAllRead(token), onSuccess: refresh, onError: toastError })
  const readOne = useMutation({ mutationFn: (id: string) => api.markRead(token, id), onSuccess: refresh, onError: toastError })
  const list = data?.notifications ?? []

  return (
    <>
      <PageHeader title="Notifications" actions={<Button variant="outline" onClick={() => readAll.mutate()} disabled={readAll.isPending}>Mark all as read</Button>} />
      <ul className={cn(CARD, "divide-y divide-line")}>
        {list.length === 0 && <li className="px-4 py-10 text-center text-sm text-ink-muted">No notifications yet.</li>}
        {list.map((n) => (
          <li key={n.id} className={cn("flex items-start gap-3 px-4 py-3", !n.readAt && "bg-surface-sunken/50")}>
            <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} />
            <div className="min-w-0 flex-1">
              {n.link ? <Link href={n.link} onClick={() => !n.readAt && readOne.mutate(n.id)} className="font-medium text-ink hover:underline">{n.title}</Link> : <span className="font-medium text-ink">{n.title}</span>}
              {n.body && <p className="text-sm text-ink-muted">{n.body}</p>}
              <p className="text-xs text-ink-muted">{formatDate(n.createdAt)}</p>
            </div>
            {!n.readAt && <Button size="sm" variant="ghost" onClick={() => readOne.mutate(n.id)}>Mark read</Button>}
          </li>
        ))}
      </ul>
    </>
  )
}
