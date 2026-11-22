"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { CARD, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api, uploadImport } from "@/lib/api/app"
import { ApiError } from "@/lib/api/client"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"

interface Issue { rowNumber: number; column: string | null; message: string }
interface Preview { rows: { email: string; fullName: string }[]; issues: Issue[]; summary: Record<string, number> }

/** Go-live staff import: template → upload → preview → commit → send invites in batches of 25 (D-16, D-31). */
export default function UserImportPage() {
  const token = useToken()
  const qc = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [left, setLeft] = useState<number | null>(null)

  const check = useMutation({ mutationFn: () => uploadImport<Preview>(token, "preview", file!), onSuccess: setPreview, onError: toastError })
  const commit = useMutation({
    mutationFn: () => uploadImport<{ created: number }>(token, "commit", file!),
    onSuccess: (r) => { toast.success(`${r.created} users created. Now send their invites.`); setPreview(null); setLeft(r.created); void qc.invalidateQueries({ queryKey: ["users"] }) },
    onError: (err) => { if (err instanceof ApiError && err.details?.issues) setPreview((p) => (p ? { ...p, issues: err.details!.issues as Issue[] } : p)); toastError(err) },
  })
  const invites = useMutation({
    mutationFn: async () => {
      let remaining = Infinity
      while (remaining > 0) {
        const r = await api.sendPendingInvites(token)
        remaining = r.remaining
        setLeft(remaining)
        if (r.sent === 0) break
      }
    },
    onSuccess: () => toast.success("Invites sent"),
    onError: toastError,
  })

  return (
    <>
      <PageHeader title="Import staff from Excel" subtitle="One row per person. Nothing is saved until you press Create." actions={
        <Button variant="outline" nativeButton={false} render={<a href="/api/users/import/template?format=xlsx" onClick={(e) => { e.preventDefault(); void downloadTemplate(token) }} />}>Download template</Button>
      } />
      <div className={`${CARD} space-y-4 p-4`}>
        <input type="file" accept=".xlsx,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null) }} className="text-sm" />
        <div className="flex gap-2">
          <Button disabled={!file || check.isPending} onClick={() => check.mutate()}>Check file</Button>
          <Button disabled={!preview || preview.issues.length > 0 || commit.isPending} onClick={() => commit.mutate()}>Create {preview?.rows.length ?? 0} users</Button>
        </div>
        {preview && (
          preview.issues.length === 0
            ? <p className="text-sm text-ink">{preview.rows.length} rows ready. {preview.summary.generatedIdCodes ?? 0} will get a generated ID Code.</p>
            : <ul className="space-y-1 text-sm text-destructive">{preview.issues.map((i, n) => <li key={n}>Row {i.rowNumber}{i.column ? `, ${i.column}` : ""}: {i.message}</li>)}</ul>
        )}
        {left !== null && (
          <div className="flex items-center gap-3 border-t border-line pt-4">
            <Button disabled={invites.isPending || left === 0} onClick={() => invites.mutate()}>Send invites{left ? ` (${left} left)` : ""}</Button>
            {left === 0 && <span className="text-sm text-ink-muted">All invites sent.</span>}
          </div>
        )}
      </div>
    </>
  )
}

async function downloadTemplate(token: string) {
  const res = await fetch("/api/users/import/template?format=xlsx", { headers: { Authorization: `Bearer ${token}` } })
  const blob = await res.blob()
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = "users-template.xlsx"
  a.click()
  URL.revokeObjectURL(a.href)
}
