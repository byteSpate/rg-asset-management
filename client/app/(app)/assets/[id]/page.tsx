"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { use } from "react"

import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { ASSET_STATUS_LABELS } from "@/lib/assets"
import { useToken } from "@/lib/auth/use-token"
import { formatDate } from "@/lib/dates"
import { openBlob } from "@/lib/files"
import { formatBdt } from "@/lib/money"

/** Where a tag's QR code lands. */
export default function AssetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const token = useToken()
  const q = useQuery({ queryKey: ["asset", id], queryFn: () => api.asset(token, id) })
  const label = useMutation({ mutationFn: () => api.assetLabelPdf(token, id), onSuccess: openBlob, onError: toastError })
  if (q.isError) return <div className={CARD}><LoadError what="this item" onRetry={() => void q.refetch()} /></div>
  if (!q.data) return <div className={CARD}><LoadingRows rows={5} /></div>
  const a = q.data.asset
  const rows: [string, React.ReactNode][] = [
    ["Category", a.categoryName],
    ["Brand / model", [a.brand, a.model].filter(Boolean).join(" ") || "—"],
    ["Serial no.", a.serialNumber ? <span className="font-mono">{a.serialNumber}</span> : "—"],
    ["Status", ASSET_STATUS_LABELS[a.status]],
    ["Reserved for", a.reservedForRef ? <Link className="font-mono text-brand-strong underline-offset-4 hover:underline" href={`/requisitions/${a.reservedForId}`}>{a.reservedForRef}</Link> : "—"],
    ["Purchased", a.purchaseDate ? formatDate(`${a.purchaseDate}T00:00:00+06:00`) : "—"],
    ["Warranty", a.warrantyEnd ? `${a.warrantyMonths} months, until ${formatDate(`${a.warrantyEnd}T00:00:00+06:00`)}` : "None recorded"],
    ["Useful life", a.usefulLifeMonths ? `${a.usefulLifeMonths} months${a.usefulLifeConfirmed ? "" : " (not yet confirmed by the IT Manager)"}` : "Not set"],
  ]
  if (a.purchaseCost !== undefined) rows.push(["Cost", a.purchaseCost ? <span className="tabular-nums">{formatBdt(a.purchaseCost)}</span> : "—"])
  if (a.vendorName !== undefined) rows.push(["Vendor", a.vendorName ?? "—"])
  return (
    <>
      <PageHeader title={a.assetTag} subtitle={a.name} actions={<Button variant="outline" disabled={label.isPending} onClick={() => label.mutate()}>Print label</Button>} />
      <dl className={`${CARD} grid max-w-2xl divide-y divide-line text-sm`}>
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3 px-4 py-2.5">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="min-w-0 text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
