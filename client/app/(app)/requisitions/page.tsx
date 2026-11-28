"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo, useState } from "react"

import { SunArc } from "@/components/brand/brand"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import type { RequisitionRow } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"
import { can } from "@/lib/permissions"
import { PUBLIC_STATUS_LABELS, STAGE_LABELS } from "@/lib/requisitions"
import { useDebounced } from "@/lib/use-debounced"
import { cn } from "@/lib/utils"

type Scope = "mine" | "dept_review" | "it_decision" | "buying" | "all"

function status(r: RequisitionRow) {
  return r.stage ? STAGE_LABELS[r.stage] : PUBLIC_STATUS_LABELS[r.publicStatus]
}

/** One list, with a tab per queue this person works (01-product-design §7). */
export default function RequisitionsPage() {
  const token = useToken()
  const { permissions } = useSession()
  const tabs = useMemo(() => {
    const t: { scope: Scope; label: string }[] = []
    if (can(permissions, "requisition.create")) t.push({ scope: "mine", label: "Mine" })
    if (can(permissions, "requisition.dept_review", "requisition.dept_review_any")) t.push({ scope: "dept_review", label: "Department check" })
    if (can(permissions, "requisition.it_decide")) t.push({ scope: "it_decision", label: "IT decision" })
    if (can(permissions, "quotation.manage", "quotation.approve", "po.manage", "po.approve")) t.push({ scope: "buying", label: "Buying" })
    if (can(permissions, "requisition.view_all")) t.push({ scope: "all", label: "All" })
    return t
  }, [permissions])
  const [picked, setPicked] = useState<Scope | null>(null)
  const scope = picked ?? tabs.find((t) => t.scope !== "mine")?.scope ?? tabs[0]?.scope ?? "mine"
  const [search, setSearch] = useState("")
  const q = useDebounced(search.trim(), 250)
  const list = useQuery({ queryKey: ["requisitions", scope, q], queryFn: () => api.requisitions(token, { scope, q }), placeholderData: (prev) => prev })
  const rows = list.data?.requisitions ?? []

  return (
    <>
      <PageHeader
        title="Requisitions"
        subtitle="Every request for an item, from the letter to the handover. Open one to see whose turn it is and what happens next."
        actions={can(permissions, "requisition.create") ? <Button nativeButton={false} render={<Link href="/requisitions/new" />}>New requisition</Button> : undefined}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tabs.length > 1 && <div role="tablist" aria-label="Which requisitions" className="flex flex-wrap gap-1 rounded-lg bg-surface-sunken p-1">
          {tabs.map((t) => (
            <button
              key={t.scope} role="tab" type="button" aria-selected={scope === t.scope} onClick={() => setPicked(t.scope)}
              className={cn("min-h-11 rounded-md px-3 text-sm font-medium md:min-h-8", scope === t.scope ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink")}
            >
              {t.label}
            </button>
          ))}
        </div>}
        <input type="search" aria-label="Search requisitions" placeholder="Search" className={`${FIELD} sm:ml-auto sm:w-56`} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className={CARD}>
        {list.isPending ? <LoadingRows /> : list.isError ? <LoadError what="the requisitions" onRetry={() => void list.refetch()} /> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">
            {scope === "mine" ? "You have no requisitions yet. Use New requisition to ask for an item." : "Nothing here right now."}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-line sm:hidden">
              {rows.map((r) => (
                <li key={r.id} className="px-4 py-3">
                  <Link href={`/requisitions/${r.id}`} className="flex min-h-11 items-center gap-2 font-mono font-medium text-brand-strong">
                    {r.waitingForMe && <SunArc className="h-2 w-4" />}{r.refNo ?? "Draft"}
                  </Link>
                  <div className="text-sm text-ink">{r.item}{r.urgency === "URGENT" && <span className="ml-2 text-xs font-semibold text-danger">Urgent</span>}</div>
                  <div className="text-xs text-ink-muted">{r.department} · {status(r)}{r.daysWithHolder !== null ? ` · ${r.daysWithHolder} d` : ""}</div>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="text-left text-xs text-ink-muted"><tr>
                  <th className="px-4 py-2 font-medium">Ref</th><th className="px-4 py-2 font-medium">Item</th><th className="px-4 py-2 font-medium">Requester</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 text-right font-medium">Days</th>
                </tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-line">
                      <td className="px-4 py-2.5 font-mono font-medium whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          {r.waitingForMe ? <SunArc className="h-2 w-4" /> : <span className="w-4" />}
                          <Link href={`/requisitions/${r.id}`} className="text-brand-strong underline-offset-4 hover:underline">{r.refNo ?? "Draft"}</Link>
                        </span>
                      </td>
                      <td className="px-4 py-2.5">{r.item}{r.urgency === "URGENT" && <span className="ml-2 text-xs font-semibold text-danger">Urgent</span>}</td>
                      <td className="px-4 py-2.5">{r.requester}<div className="text-xs text-ink-muted">{r.department}</div></td>
                      <td className="px-4 py-2.5 text-ink-body">{status(r)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.daysWithHolder ?? "—"}</td>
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
