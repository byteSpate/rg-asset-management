"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { ChartsGrid } from "@/components/reports/charts"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { ReportTable } from "@/lib/api/types"
import { ASSET_STATUS_LABELS } from "@/lib/assets"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"
import { openBlob, saveBlob } from "@/lib/files"
import { formatBdt } from "@/lib/money"
import { reportQuery, visibleReports, type FilterKey, type ReportKey } from "@/lib/reports"
import { cn } from "@/lib/utils"

type Filters = Partial<Record<FilterKey, string>>

function cell(kind: ReportTable["columns"][number]["kind"], v: string | number | null | undefined) {
  if (v == null || v === "") return "—"
  return kind === "money" ? formatBdt(v) : String(v)
}

/** The 8 reports (01 §8): pick one, filter, read it here, download Excel or PDF. */
export default function ReportsPage() {
  const token = useToken()
  const { permissions } = useSession()
  const reports = visibleReports(permissions)
  const [key, setKey] = useState<ReportKey>(reports[0]?.key ?? "register")
  const [filters, setFilters] = useState<Filters>({})
  const def = reports.find((r) => r.key === key)
  const query = reportQuery(filters, "json")
  const q = useQuery({ queryKey: ["report", key, query], queryFn: () => api.report(token, key, query), enabled: !!def, placeholderData: (p) => p })
  const charts = useQuery({ queryKey: ["charts"], queryFn: () => api.charts(token), enabled: reports.length > 0 })
  const cats = useQuery({ queryKey: ["categories", "all"], queryFn: () => api.categories(token, true), enabled: !!def?.filters.includes("categoryId") })
  const depts = useQuery({ queryKey: ["departments"], queryFn: () => api.departments(token), enabled: !!def?.filters.includes("departmentId") })
  const file = useMutation({
    mutationFn: async (format: "xlsx" | "pdf") => ({ format, blob: await api.reportFile(token, key, reportQuery(filters, format)) }),
    onSuccess: ({ format, blob }) => (format === "pdf" ? openBlob(blob) : saveBlob(blob, `${key}-${new Date().toISOString().slice(0, 10)}.xlsx`)),
    onError: toastError,
  })
  const set = (k: FilterKey, v: string) => setFilters((f) => ({ ...f, [k]: v }))

  if (reports.length === 0) return <PageHeader title="Reports" subtitle="You don't have access to reports." />
  const t = q.data?.report
  return (
    <>
      <PageHeader title="Reports" subtitle="Read them here, or download for Excel or print." />
      {charts.data && <div className="mb-6"><ChartsGrid c={charts.data.charts} /></div>}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Reports" className={`${CARD} h-fit p-2`}>
          <ul className="grid gap-1">
            {reports.map((r) => (
              <li key={r.key}>
                <button type="button" aria-current={r.key === key || undefined} onClick={() => { setKey(r.key); setFilters({}) }}
                  className={cn("grid min-h-11 w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-hover", r.key === key && "bg-brand-tint")}>
                  <span className="font-medium text-ink">{r.title}</span>
                  <span className="text-xs text-ink-muted">{r.description}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <section className={`${CARD} min-w-0`}>
          <div className="flex flex-wrap items-end gap-3 border-b border-line p-4">
            {def?.filters.includes("status") && (
              <label className="grid gap-1 text-sm">Status
                <select className={`${FIELD} w-40`} value={filters.status ?? ""} onChange={(e) => set("status", e.target.value)}>
                  <option value="">Any</option>{Object.entries(ASSET_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
            )}
            {def?.filters.includes("categoryId") && (
              <label className="grid gap-1 text-sm">Category
                <select className={`${FIELD} w-44`} value={filters.categoryId ?? ""} onChange={(e) => set("categoryId", e.target.value)}>
                  <option value="">Any</option>{cats.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            {def?.filters.includes("departmentId") && (
              <label className="grid gap-1 text-sm">Department
                <select className={`${FIELD} w-48`} value={filters.departmentId ?? ""} onChange={(e) => set("departmentId", e.target.value)}>
                  <option value="">Any</option>{depts.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
            )}
            {def?.filters.includes("days") && (
              <label className="grid gap-1 text-sm">Within
                <select className={`${FIELD} w-32`} value={filters.days ?? (key === "warranty" ? "30" : "90")} onChange={(e) => set("days", e.target.value)}>
                  {[30, 60, 90, ...(key === "useful-life" ? [180, 365] : [])].map((d) => <option key={d} value={d}>{d} days</option>)}
                </select>
              </label>
            )}
            {def?.filters.includes("from") && <label className="grid gap-1 text-sm">From<input type="date" className={`${FIELD} w-40`} value={filters.from ?? ""} onChange={(e) => set("from", e.target.value)} /></label>}
            {def?.filters.includes("to") && <label className="grid gap-1 text-sm">To<input type="date" className={`${FIELD} w-40`} value={filters.to ?? ""} onChange={(e) => set("to", e.target.value)} /></label>}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" disabled={file.isPending} onClick={() => file.mutate("xlsx")}>Excel</Button>
              <Button variant="outline" disabled={file.isPending} onClick={() => file.mutate("pdf")}>PDF</Button>
            </div>
          </div>
          {q.isError ? <LoadError what="this report" onRetry={() => void q.refetch()} /> : !t ? <LoadingRows rows={5} /> : (
            <>
              <p className="px-4 pt-3 text-xs text-ink-muted">{t.subtitle} · {t.rows.length} row{t.rows.length === 1 ? "" : "s"}</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-sm">
                  <thead className="text-left text-xs text-ink-muted"><tr>{t.columns.map((c) => <th key={c.key} className={cn("px-4 py-2 font-medium", (c.kind === "money" || c.kind === "int") && "text-right")}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {t.rows.length === 0 ? <tr><td colSpan={t.columns.length} className="px-4 py-10 text-center text-ink-muted">Nothing to show for these filters.</td></tr> : t.rows.map((r, i) => (
                      <tr key={i} className="border-t border-line">{t.columns.map((c) => <td key={c.key} className={cn("px-4 py-2", (c.kind === "money" || c.kind === "int") && "text-right tabular-nums", c.key === "tag" && "font-mono")}>{cell(c.kind, r[c.key])}</td>)}</tr>
                    ))}
                    {t.totals && <tr className="border-t-2 border-ink font-medium">{t.columns.map((c, i) => <td key={c.key} className={cn("px-4 py-2", (c.kind === "money" || c.kind === "int") && "text-right tabular-nums")}>{i === 0 ? "Total" : t.totals![c.key] != null ? cell(c.kind, t.totals![c.key]) : ""}</td>)}</tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  )
}
