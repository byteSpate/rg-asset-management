"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"

import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { api } from "@/lib/api/app"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime, waitedLabel } from "@/lib/dates"

/** POs the vendor has, waiting for the Store to record what arrived (01 §4 step 6). */
export default function ReceivingPage() {
  const token = useToken()
  const list = useQuery({ queryKey: ["receiving"], queryFn: () => api.receivingQueue(token) })
  const rows = list.data?.orders ?? []
  return (
    <>
      <PageHeader title="Receiving" subtitle="Purchase orders the vendor has. Record each delivery when it arrives, even if it's only part of the order." />
      <div className={CARD}>
        {list.isPending ? <LoadingRows /> : list.isError ? <LoadError what="the deliveries" onRetry={() => void list.refetch()} /> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">Nothing on its way. A PO shows here once it has been sent to the vendor.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.poId}>
                <Link href={`/receiving/${r.poId}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-surface-hover">
                  <span className="basis-full font-mono font-medium text-brand-strong sm:basis-auto">{r.poNo}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{r.itemName} · {r.outstanding} of {r.quantity} still to come</span>
                    <span className="block truncate text-xs text-ink-muted">{[r.vendorName, r.requisitionRef, r.sentAt && `sent ${formatDateTime(r.sentAt)} (${waitedLabel(r.sentAt)})`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-xs font-medium text-brand-strong">{r.status === "SENT" ? "Receive" : "Receive the rest"} →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
