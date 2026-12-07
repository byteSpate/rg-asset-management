"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"

import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { api } from "@/lib/api/app"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime, waitedLabel } from "@/lib/dates"

/** Units delivered and waiting for their QC check (01 §4 step 7). Oldest first. */
export default function QcQueuePage() {
  const token = useToken()
  const list = useQuery({ queryKey: ["qc"], queryFn: () => api.qcQueue(token) })
  const rows = list.data?.units ?? []
  return (
    <>
      <PageHeader title="QC" subtitle="Each delivered unit, oldest first. Open one, tick its checklist, then pass or fail it. Passing creates the item and its Asset Tag." />
      <div className={CARD}>
        {list.isPending ? <LoadingRows /> : list.isError ? <LoadError what="the QC queue" onRetry={() => void list.refetch()} /> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">Nothing waiting. Units show here as soon as the Store records a delivery.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((u) => (
              <li key={u.unitId}>
                <Link href={`/qc/${u.unitId}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-surface-hover">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{[u.itemName, u.brand, u.model].filter(Boolean).join(" · ")}</span>
                    <span className="block text-xs text-ink-muted">
                      {u.serialNumber && <span className="font-mono">S/N {u.serialNumber} · </span>}
                      <span className="font-mono">{u.grnNo}</span> · {formatDateTime(u.receivedAt)} ({waitedLabel(u.receivedAt)}){u.requisitionRef ? ` · ${u.requisitionRef}` : ""}
                    </span>
                  </span>
                  <span className="text-xs font-medium text-brand-strong">Check →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
