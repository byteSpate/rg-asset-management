"use client"

import { RiErrorWarningLine } from "@remixicon/react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"

import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { api } from "@/lib/api/app"
import { useToken } from "@/lib/auth/use-token"
import { STAGE_LABELS } from "@/lib/requisitions"
import { cn } from "@/lib/utils"

function Days({ n, stuck }: { n: number; stuck: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1 tabular-nums", stuck && "rounded-full bg-danger-tint px-2 font-semibold text-danger")}>
      {stuck && <RiErrorWarningLine className="size-3.5" aria-hidden />}
      {n}
      {stuck && <span className="sr-only"> days, stuck</span>}
    </span>
  )
}

/** Management's board: who holds each open requisition, and for how long (SRS §4, D-23). */
export default function TrackingPage() {
  const token = useToken()
  const board = useQuery({ queryKey: ["tracking"], queryFn: () => api.tracking(token), refetchInterval: 60_000 })
  const rows = board.data?.rows ?? []
  return (
    <>
      <PageHeader title="Tracking" subtitle="Every open requisition, longest with one person first. Open one to see whose turn it is and what happens next. Days are calendar days." />
      <div className={CARD}>
        {board.isPending ? <LoadingRows rows={5} /> : board.isError ? <LoadError what="the tracking board" onRetry={() => void board.refetch()} /> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">No open requisitions.</p>
        ) : (
          <>
            <ul className="divide-y divide-line sm:hidden">
              {rows.map((r) => (
                <li key={r.id} className="px-4 py-3 text-sm">
                  <Link href={`/requisitions/${r.id}`} className="inline-flex min-h-11 items-center font-mono font-medium text-brand-strong">{r.refNo}</Link>
                  <div>{r.item} · {r.department}</div>
                  <div className="flex items-center gap-2 text-ink-muted">{STAGE_LABELS[r.stage]} · {r.holder} · <Days n={r.daysWithHolder} stuck={r.stuck} /> d</div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[44rem] text-sm">
                <thead className="text-left text-xs text-ink-muted"><tr>
                  <th className="px-4 py-2 font-medium">Requisition</th><th className="px-4 py-2 font-medium">Item</th><th className="px-4 py-2 font-medium">Stage</th><th className="px-4 py-2 font-medium">With</th><th className="px-4 py-2 text-right font-medium">Days</th><th className="px-4 py-2 text-right font-medium">Total days</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-line">
                      <td className="px-4 py-2.5 font-mono font-medium whitespace-nowrap"><Link href={`/requisitions/${r.id}`} className="text-brand-strong underline-offset-4 hover:underline">{r.refNo}</Link></td>
                      <td className="px-4 py-2.5">{r.item}<div className="text-xs text-ink-muted">{r.department}</div></td>
                      <td className="px-4 py-2.5">{STAGE_LABELS[r.stage]}</td>
                      <td className="px-4 py-2.5 text-ink-body">{r.holder}</td>
                      <td className="px-4 py-2.5 text-right"><Days n={r.daysWithHolder} stuck={r.stuck} /></td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-muted">{r.totalDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  )
}
