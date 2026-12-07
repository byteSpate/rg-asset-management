"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { toast } from "sonner"

import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime } from "@/lib/dates"

/** What I hold. The one place an employee confirms a handover (01 §4 step 8). */
export default function MyItemsPage() {
  const token = useToken()
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ["my-items"], queryFn: () => api.myItems(token) })
  const ack = useMutation({
    mutationFn: (assignmentId: string) => api.acknowledge(token, assignmentId),
    onSuccess: () => { toast.success("Thanks. Recorded that you have it."); void qc.invalidateQueries({ queryKey: ["my-items"] }); void qc.invalidateQueries({ queryKey: ["waiting"] }) },
    onError: toastError,
  })
  const rows = list.data?.assets ?? []
  return (
    <>
      <PageHeader title="My items" subtitle="Everything the company has handed to you. Tell IT if something here isn't with you." />
      <div className={CARD}>
        {list.isPending ? <LoadingRows /> : list.isError ? <LoadError what="your items" onRetry={() => void list.refetch()} /> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">You don&apos;t hold any company items right now.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                <Link href={`/assets/${a.id}`} className="min-w-0 flex-1">
                  <span className="block font-mono font-medium text-brand-strong">{a.assetTag}</span>
                  <span className="block text-ink">{a.name}</span>
                  <span className="block text-xs text-ink-muted">{a.serialNumber ? `S/N ${a.serialNumber} · ` : ""}since {a.assignment ? formatDateTime(a.assignment.assignedAt) : "—"}</span>
                </Link>
                {a.assignment && !a.assignment.acknowledgedAt
                  ? <Button disabled={ack.isPending} onClick={() => ack.mutate(a.assignment!.id)}>I have it</Button>
                  : <span className="text-xs text-ink-muted">Confirmed</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
