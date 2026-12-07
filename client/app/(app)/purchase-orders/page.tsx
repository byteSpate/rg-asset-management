"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"

import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { api } from "@/lib/api/app"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime } from "@/lib/dates"
import { formatBdt } from "@/lib/money"
import { PO_STATUS_LABELS } from "@/lib/purchase-orders"

export default function PurchaseOrdersPage() {
  const token = useToken()
  const list = useQuery({ queryKey: ["purchase-orders"], queryFn: () => api.purchaseOrders(token) })
  const rows = list.data?.purchaseOrders ?? []
  return (
    <>
      <PageHeader title="Purchase orders" subtitle="Every PO, newest first. Open one to prepare, approve or send it. A PO is emailed to the vendor once it is approved." />
      <div className={CARD}>
        {list.isPending ? <LoadingRows /> : list.isError ? <LoadError what="the purchase orders" onRetry={() => void list.refetch()} /> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">No purchase orders yet. One is drafted when the IT Manager approves a quotation.</p>
        ) : (
          <>
            <ul className="divide-y divide-line sm:hidden">
              {rows.map((p) => (
                <li key={p.id} className="px-4 py-3 text-sm">
                  <Link href={`/purchase-orders/${p.id}`} className="inline-flex min-h-11 items-center font-mono font-medium text-brand-strong">{p.poNo}</Link>
                  <div>{p.vendorName} · <span className="tabular-nums">{formatBdt(p.total)}</span></div>
                  <div className="text-xs text-ink-muted">{PO_STATUS_LABELS[p.status]} · {p.requisitionRef}</div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="text-left text-xs text-ink-muted"><tr>
                  <th className="px-4 py-2 font-medium">PO</th><th className="px-4 py-2 font-medium">Vendor</th><th className="px-4 py-2 font-medium">Requisition</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 text-right font-medium">Total</th><th className="px-4 py-2 font-medium">Created</th>
                </tr></thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className="border-t border-line">
                      <td className="px-4 py-2.5 font-mono font-medium"><Link href={`/purchase-orders/${p.id}`} className="text-brand-strong underline-offset-4 hover:underline">{p.poNo}</Link></td>
                      <td className="px-4 py-2.5">{p.vendorName}</td>
                      <td className="px-4 py-2.5 font-mono">{p.requisitionRef}</td>
                      <td className="px-4 py-2.5">{PO_STATUS_LABELS[p.status]}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatBdt(p.total)}</td>
                      <td className="px-4 py-2.5 text-ink-muted">{formatDateTime(p.createdAt)}</td>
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
