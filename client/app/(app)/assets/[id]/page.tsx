"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { use } from "react"

import { AssetActions } from "@/components/assets/asset-actions"
import { Heading } from "@/components/ds/heading"
import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { HistoryEvent } from "@/lib/api/types"
import { ASSET_STATUS_LABELS, lifeBar, usefulLifeEnd } from "@/lib/assets"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"
import { formatDate, formatDateTime } from "@/lib/dates"
import { openBlob } from "@/lib/files"
import { formatBdt } from "@/lib/money"
import { can } from "@/lib/permissions"
import { cn } from "@/lib/utils"

const ymdDate = (ymd: string) => formatDate(`${ymd}T00:00:00+06:00`)
const DOT: Partial<Record<HistoryEvent["kind"], string>> = { QC_FAILED: "bg-danger", RETIRED: "bg-ink-muted", RETURNED_ON_LEAVING: "bg-warning", HANDOVER_CORRECTED: "bg-warning", CORRECTED: "bg-info" }

function Bar({ label, start, end }: { label: string; start: string; end: string }) {
  const b = lifeBar(start, end)
  return (
    <div className="grid gap-1">
      <div className="flex justify-between text-sm"><span className="text-ink-muted">{label}</span><span className={cn("font-medium", b.daysLeft === 0 ? "text-danger" : b.daysLeft < 30 ? "text-warning" : "text-ink")}>{b.label}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-sunken" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(b.used * 100)}>
        <div className={cn("h-full rounded-full", b.daysLeft === 0 ? "bg-danger" : b.daysLeft < 30 ? "bg-warning" : "bg-brand-strong")} style={{ width: `${b.used * 100}%` }} />
      </div>
      <div className="text-xs text-ink-muted">{ymdDate(start)} → {ymdDate(end)}</div>
    </div>
  )
}

/** One item, its whole history (01 §6). Printable. The QR code on its tag lands here. */
export default function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const token = useToken()
  const { permissions } = useSession()
  const q = useQuery({ queryKey: ["asset", id], queryFn: () => api.asset(token, id) })
  const h = useQuery({ queryKey: ["asset-history", id], queryFn: () => api.assetHistory(token, id) })
  const label = useMutation({ mutationFn: () => api.assetLabelPdf(token, id), onSuccess: openBlob, onError: toastError })
  if (q.isError) return <div className={CARD}><LoadError what="this item" onRetry={() => void q.refetch()} /></div>
  if (!q.data) return <div className={CARD}><LoadingRows rows={5} /></div>
  const a = q.data.asset
  const staff = can(permissions, "asset.view_all", "receiving.manage", "qc.inspect")
  const lifeEnd = usefulLifeEnd(a.purchaseDate, a.usefulLifeMonths)
  const rows: [string, React.ReactNode][] = [
    ["Category", a.categoryName],
    ["Brand / model", [a.brand, a.model].filter(Boolean).join(" ") || "—"],
    ["Serial no.", a.serialNumber ? <span className="font-mono">{a.serialNumber}</span> : "—"],
    ["Held by", a.holder ? <>{a.holder.fullName} <span className="font-mono text-xs text-ink-muted">{a.holder.idCode}</span>{a.assignment && !a.assignment.acknowledgedAt && <span className="text-ink-muted"> · not yet confirmed</span>}</> : "Nobody (in the store)"],
    ["Reserved for", a.reservedForRef ? <Link className="font-mono text-brand-strong underline-offset-4 hover:underline" href={`/requisitions/${a.reservedForId}`}>{a.reservedForRef}</Link> : "—"],
    ["Location", a.location ?? "—"],
    ["Purchased", a.purchaseDate ? ymdDate(a.purchaseDate) : "—"],
    ["Useful life", a.usefulLifeMonths ? `${a.usefulLifeMonths} months${a.usefulLifeConfirmed ? "" : " (not yet confirmed by the IT Manager)"}` : "Not set"],
  ]
  if (a.purchaseCost !== undefined) rows.push(["Cost", a.purchaseCost ? <span className="tabular-nums">{formatBdt(a.purchaseCost)}</span> : "—"])
  if (a.vendorName !== undefined) rows.push(["Vendor", a.vendorName ?? "—"])
  if (a.retiredAt) rows.push(["Retired", `${formatDateTime(a.retiredAt)}: ${a.retirementReason ?? ""}`])

  return (
    <>
      <PageHeader
        title={a.assetTag}
        subtitle={`${a.name} · ${ASSET_STATUS_LABELS[a.status]}${a.needsCheck ? " · needs a check" : ""}${a.needsRecheck ? " · waiting for QC re-check" : ""}`}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          {staff && <Button variant="outline" nativeButton={false} render={<Link href="/items" />}>All items</Button>}
          <Button variant="outline" onClick={() => window.print()}>Print</Button>
          {staff && <Button variant="outline" disabled={label.isPending} onClick={() => label.mutate()}>Tag label</Button>}
        </div>}
      />
      <div className="mb-4"><AssetActions asset={a} /></div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <dl className={`${CARD} grid divide-y divide-line text-sm`}>
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 px-4 py-2.5">
                <dt className="text-ink-muted">{k}</dt>
                <dd className="min-w-0 text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {(a.warrantyStart && a.warrantyEnd) || (a.purchaseDate && lifeEnd) ? (
            <section className={`${CARD} grid gap-4 p-4`} aria-label="Warranty and useful life">
              {a.warrantyStart && a.warrantyEnd && <Bar label={`Warranty (${a.warrantyMonths} months)`} start={a.warrantyStart} end={a.warrantyEnd} />}
              {a.purchaseDate && lifeEnd && <Bar label="Useful life" start={a.purchaseDate} end={lifeEnd} />}
            </section>
          ) : null}
        </div>
        <section className={CARD} aria-labelledby="hist-h">
          <div className="border-b border-line px-4 py-3"><Heading level="card" as="h2" id="hist-h">History</Heading></div>
          {h.isPending ? <LoadingRows rows={4} /> : h.isError ? <LoadError what="the history" onRetry={() => void h.refetch()} /> : (
            <ol className="grid gap-0 px-4 py-3">
              {h.data.events.map((e, i) => (
                <li key={i} className="relative grid grid-cols-[1rem_minmax(0,1fr)] gap-3 pb-4 last:pb-0">
                  <span aria-hidden className={cn("mt-1.5 size-2.5 rounded-full", DOT[e.kind] ?? "bg-brand-strong")} />
                  <div className="min-w-0 text-sm">
                    <div className="font-medium text-ink">{e.title}</div>
                    {e.detail && <div className="whitespace-pre-line text-ink-soft">{e.detail}</div>}
                    <div className="text-xs text-ink-muted">{formatDateTime(e.at)}{e.actorName ? ` · ${e.actorName}` : ""}</div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  )
}
