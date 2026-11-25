"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"

import { CARD, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api, uploadImport } from "@/lib/api/app"
import { ApiError } from "@/lib/api/client"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"
import { saveBlob } from "@/lib/files"
import { cn } from "@/lib/utils"

interface Issue { rowNumber: number; column: string | null; message: string }
interface Preview { rows: unknown[]; issues: Issue[]; summary: Record<string, number> }

const KINDS = {
  vendors: { base: "/api/golive/vendors", title: "Vendors", noun: "vendors", hint: "Do this first: items refer to vendors by name." },
  items: { base: "/api/golive/items", title: "Existing items", noun: "items", hint: "One row per item already in use or in the store. A Holder ID Code hands it to that person, already confirmed." },
} as const
type Kind = keyof typeof KINDS

/** Go-live week (D-19): import vendors, then existing items with who holds them. Staff import is under Users. */
export default function GoLiveImportPage() {
  const token = useToken()
  const qc = useQueryClient()
  const [kind, setKind] = useState<Kind>("vendors")
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const k = KINDS[kind]
  const reset = (next: Kind) => { setKind(next); setFile(null); setPreview(null) }

  const template = useMutation({ mutationFn: () => api.importTemplate(token, k.base), onSuccess: (b) => saveBlob(b, `${kind}-template.xlsx`), onError: toastError })
  const check = useMutation({ mutationFn: () => uploadImport<Preview>(token, "preview", file!, k.base), onSuccess: setPreview, onError: toastError })
  const commit = useMutation({
    mutationFn: () => uploadImport<{ created: number; assigned?: number }>(token, "commit", file!, k.base),
    onSuccess: (r) => {
      toast.success(`${r.created} ${k.noun} imported${r.assigned ? `, ${r.assigned} handed to their holders` : ""}.`)
      setPreview(null); setFile(null)
      void qc.invalidateQueries()
    },
    onError: (err) => { if (err instanceof ApiError && err.details?.issues) setPreview((p) => (p ? { ...p, issues: err.details!.issues as Issue[] } : p)); toastError(err) },
  })

  return (
    <>
      <PageHeader title="Go-live import" subtitle="For go-live week only. Nothing is saved until you press Import, and then it's all rows or none." actions={<Button variant="outline" nativeButton={false} render={<Link href="/admin/users/import" />}>Import staff</Button>} />
      <div role="tablist" aria-label="What to import" className="mb-4 flex gap-2">
        {(Object.keys(KINDS) as Kind[]).map((x) => (
          <button key={x} role="tab" aria-selected={x === kind} onClick={() => reset(x)} className={cn("min-h-11 rounded-lg border px-4 text-sm", x === kind ? "border-brand-strong bg-brand-tint font-medium" : "border-line bg-surface")}>{KINDS[x].title}</button>
        ))}
      </div>
      <div className={`${CARD} grid gap-4 p-4`}>
        <p className="text-sm text-ink-soft">{k.hint}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={template.isPending} onClick={() => template.mutate()}>Download template</Button>
        </div>
        <input key={kind} type="file" accept=".xlsx,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null) }} className="text-sm" />
        <div className="flex gap-2">
          <Button disabled={!file || check.isPending} onClick={() => check.mutate()}>Check file</Button>
          <Button disabled={!preview || preview.issues.length > 0 || commit.isPending} onClick={() => commit.mutate()}>Import {preview?.rows.length ?? 0} {k.noun}</Button>
        </div>
        {preview && (preview.issues.length === 0
          ? <p className="text-sm text-ink">{preview.rows.length} rows ready.{preview.summary.withHolder ? ` ${preview.summary.withHolder} go to a holder.` : ""}{preview.summary.newTags ? ` ${preview.summary.newTags} get a new Asset Tag.` : ""}</p>
          : <ul className="space-y-1 text-sm text-danger">{preview.issues.map((i, n) => <li key={n}>Row {i.rowNumber}{i.column ? `, ${i.column}` : ""}: {i.message}</li>)}</ul>)}
      </div>
    </>
  )
}
