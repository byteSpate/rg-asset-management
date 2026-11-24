"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/shell/confirm-dialog"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { Category } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"

const IT_CHECKS = "Powers on\nNo physical damage\nMatches PO spec\nSerial recorded"
const NON_IT_CHECKS = "No damage\nMatches PO spec\nAll parts present"

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean)
const monthsOrNull = (s: string) => (s.trim() ? Number(s) : null)

/** Item types for requisitions, with their QC checklist and defaults (D-25). */
export default function CategoriesPage() {
  const token = useToken()
  const qc = useQueryClient()
  const cats = useQuery({ queryKey: ["categories", "all"], queryFn: () => api.categories(token, true) })
  const [confirming, setConfirming] = useState<Category | null>(null)
  const [form, setForm] = useState({ code: "", name: "", classification: "IT" as "IT" | "NON_IT", requiresSerial: true, life: "", warranty: "", checklist: IT_CHECKS })
  const refresh = () => void qc.invalidateQueries({ queryKey: ["categories"] })

  const create = useMutation({
    mutationFn: () =>
      api.createCategory(token, {
        code: form.code, name: form.name, classification: form.classification, requiresSerial: form.requiresSerial,
        defaultUsefulLifeMonths: monthsOrNull(form.life), defaultWarrantyMonths: monthsOrNull(form.warranty), qcChecklist: lines(form.checklist),
      }),
    onSuccess: () => {
      toast.success("Category added")
      setForm({ code: "", name: "", classification: "IT", requiresSerial: true, life: "", warranty: "", checklist: IT_CHECKS })
      refresh()
    },
    onError: toastError,
  })
  const toggle = useMutation({
    mutationFn: (c: Category) => api.updateCategory(token, c.id, { isActive: !c.isActive }),
    onSuccess: () => { setConfirming(null); refresh() },
    onError: (err) => { setConfirming(null); toastError(err) },
  })

  const setClass = (classification: "IT" | "NON_IT") =>
    setForm((f) => ({ ...f, classification, requiresSerial: classification === "IT", checklist: classification === "IT" ? IT_CHECKS : NON_IT_CHECKS }))

  return (
    <>
      <PageHeader title="Categories" subtitle="The kinds of item people can ask for. Each one carries its own QC checklist." />
      <form
        className={`${CARD} mb-4 grid gap-3 p-4 md:grid-cols-2`}
        onSubmit={(e) => { e.preventDefault(); create.mutate() }}
      >
        <label className="grid gap-1 text-sm">Code<input required className={FIELD} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="LAPTOP" /></label>
        <label className="grid gap-1 text-sm">Name<input required className={FIELD} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Laptop" /></label>
        <label className="grid gap-1 text-sm">
          Kind
          <select className={FIELD} value={form.classification} onChange={(e) => setClass(e.target.value as "IT" | "NON_IT")}>
            <option value="IT">IT item</option>
            <option value="NON_IT">Non-IT item (e.g. furniture)</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 self-end text-sm md:min-h-9">
          <input type="checkbox" className="size-4 accent-brand-strong" checked={form.requiresSerial} onChange={(e) => setForm({ ...form, requiresSerial: e.target.checked })} />
          Each unit has a serial number
        </label>
        <label className="grid gap-1 text-sm">Useful life (months)<input inputMode="numeric" className={FIELD} value={form.life} onChange={(e) => setForm({ ...form, life: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="grid gap-1 text-sm">Warranty (months)<input inputMode="numeric" className={FIELD} value={form.warranty} onChange={(e) => setForm({ ...form, warranty: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="grid gap-1 text-sm md:col-span-2">
          QC checklist (one check per line)
          <textarea rows={4} className={`${FIELD} h-auto py-2`} value={form.checklist} onChange={(e) => setForm({ ...form, checklist: e.target.value })} />
        </label>
        <div className="md:col-span-2"><Button type="submit" disabled={create.isPending}>Add category</Button></div>
      </form>
      <div className={CARD}>
        {cats.isPending ? <LoadingRows /> : cats.isError ? <LoadError what="the categories" onRetry={() => void cats.refetch()} /> : cats.data.categories.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">No categories yet. Add the first one above.</p>
        ) : (
          <ul className="divide-y divide-line">
            {cats.data.categories.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="w-24 font-mono font-medium">{c.code}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-ink">{c.name}{!c.isActive && <span className="ml-2 text-xs font-normal text-ink-muted">(inactive)</span>}</div>
                  <div className="text-xs text-ink-muted">
                    {c.classification === "IT" ? "IT item" : "Non-IT item"} · {c.requiresSerial ? "serial numbers" : "no serial numbers"}
                    {c.defaultUsefulLifeMonths ? ` · life ${c.defaultUsefulLifeMonths} months` : ""}
                    {c.defaultWarrantyMonths ? ` · warranty ${c.defaultWarrantyMonths} months` : ""}
                  </div>
                  <div className="text-xs text-ink-muted">QC: {c.qcChecklist.join(" · ")}</div>
                </div>
                {c.isActive
                  ? <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" onClick={() => setConfirming(c)}>Deactivate</Button>
                  : <Button size="sm" variant="ghost" onClick={() => toggle.mutate(c)}>Reactivate</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(v) => !v && setConfirming(null)}
        title={`Deactivate ${confirming?.name ?? ""}?`}
        description="No one can pick it for new requisitions. Items and requisitions that already use it stay. You can reactivate it later."
        confirmLabel="Deactivate"
        pending={toggle.isPending}
        onConfirm={() => confirming && toggle.mutate(confirming)}
      />
    </>
  )
}
