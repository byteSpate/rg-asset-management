"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState } from "react"

import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { api } from "@/lib/api/app"
import type { AssetStatus } from "@/lib/api/types"
import { ASSET_STATUS_LABELS } from "@/lib/assets"
import { useToken } from "@/lib/auth/use-token"
import { useDebounced } from "@/lib/use-debounced"
import { cn } from "@/lib/utils"

const TONE: Record<AssetStatus, string> = { IN_STORE: "bg-surface-sunken text-ink-soft", RESERVED: "bg-info-tint text-info-ink", IN_USE: "bg-success-tint text-success", RETIRED: "bg-surface-sunken text-ink-muted line-through" }

/** The item register (SRS §5): every tagged item, its status and who holds it. */
export default function ItemsPage() {
  const token = useToken()
  const [search, setSearch] = useState("")
  // Links from the home page carry a filter: /items?status=IN_STORE, /items?unconfirmed=1.
  const params = useSearchParams()
  const [status, setStatus] = useState<AssetStatus | "">(() => {
    const s = params.get("status")
    return s && s in ASSET_STATUS_LABELS ? (s as AssetStatus) : ""
  })
  const [unconfirmed, setUnconfirmed] = useState(params.get("unconfirmed") === "1")
  const q = useDebounced(search.trim(), 250)
  const list = useQuery({ queryKey: ["assets", q, status, unconfirmed], queryFn: () => api.assets(token, { q, status, unconfirmed: unconfirmed ? "1" : "" }), placeholderData: (p) => p })
  const rows = list.data?.assets ?? []
  return (
    <>
      <PageHeader title="Items" subtitle="Every tagged item. Open one to see its whole history. Status is worked out from what happened to it, never typed in." />
      <div className="mb-4 flex flex-wrap gap-2">
        <input type="search" aria-label="Search items" placeholder="Tag, serial, model or holder" className={`${FIELD} sm:w-72`} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Status" className={`${FIELD} w-auto`} value={status} onChange={(e) => setStatus(e.target.value as AssetStatus | "")}>
          <option value="">Any status</option>
          {(Object.keys(ASSET_STATUS_LABELS) as AssetStatus[]).map((s) => <option key={s} value={s}>{ASSET_STATUS_LABELS[s]}</option>)}
        </select>
        {unconfirmed && (
          <button type="button" onClick={() => setUnconfirmed(false)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-sun bg-sun-tint px-3 text-sm text-ink md:min-h-9" aria-label="Clear filter: useful life not confirmed">
            Useful life not confirmed <span aria-hidden className="text-ink-muted">×</span>
          </button>
        )}
      </div>
      <div className={CARD}>
        {list.isPending ? <LoadingRows /> : list.isError ? <LoadError what="the items" onRetry={() => void list.refetch()} /> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">{q || status || unconfirmed ? "No items match." : "No items yet. Items appear when QC passes a delivery, or from the go-live import."}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((a) => (
              <li key={a.id}>
                <Link href={`/assets/${a.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-surface-hover">
                  <span className="basis-full font-mono font-medium text-brand-strong sm:basis-auto sm:w-32">{a.assetTag}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{a.name}</span>
                    <span className="block truncate text-xs text-ink-muted">{[a.categoryName, a.serialNumber && `S/N ${a.serialNumber}`, a.holder && `${a.holder.fullName} (${a.holder.idCode})`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {a.needsCheck && <span className="rounded-full bg-warning-tint px-2 py-0.5 text-xs text-warning">Needs check</span>}
                    {a.needsRecheck && <span className="rounded-full bg-warning-tint px-2 py-0.5 text-xs text-warning">QC re-check</span>}
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", TONE[a.status])}>{ASSET_STATUS_LABELS[a.status]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
