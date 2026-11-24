"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ConfirmDialog } from "@/components/shell/confirm-dialog"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"

export default function DepartmentsPage() {
  const token = useToken()
  const qc = useQueryClient()
  const deps = useQuery({ queryKey: ["departments", "all"], queryFn: () => api.departments(token, true) })
  const [confirming, setConfirming] = useState<{ id: string; name: string; isActive: boolean } | null>(null)
  const [code, setCode] = useState("")
  const [name, setName] = useState("")
  const refresh = () => void qc.invalidateQueries({ queryKey: ["departments"] })
  const create = useMutation({ mutationFn: () => api.createDepartment(token, { code, name }), onSuccess: () => { setCode(""); setName(""); refresh() }, onError: toastError })
  const toggle = useMutation({
    mutationFn: (d: { id: string; isActive: boolean }) => api.updateDepartment(token, d.id, { isActive: !d.isActive }),
    onSuccess: () => { setConfirming(null); refresh() },
    onError: (err) => { setConfirming(null); toastError(err) },
  })

  return (
    <>
      <PageHeader title="Departments" subtitle="Requisitions are checked by reviewers in the requester's department." />
      <form className={`${CARD} mb-4 grid gap-2 p-4 sm:grid-cols-[8rem_1fr_auto]`} onSubmit={(e) => { e.preventDefault(); create.mutate() }}>
        <input required aria-label="Code" placeholder="Code" className={FIELD} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <input required aria-label="Name" placeholder="Name" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={create.isPending}>Add department</Button>
      </form>
      <div className={CARD}>
        {deps.isPending ? <LoadingRows /> : deps.isError ? <LoadError what="the departments" onRetry={() => void deps.refetch()} /> : deps.data.departments.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">No departments yet. Add the first one above.</p>
        ) : (
          <ul className="divide-y divide-line">
            {deps.data.departments.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="w-24 font-mono font-medium">{d.code}</span>
                <span className="flex-1">{d.name}{!d.isActive && <span className="ml-2 text-xs text-ink-muted">(inactive)</span>}</span>
                {d.isActive
                  ? <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" onClick={() => setConfirming(d)}>Deactivate</Button>
                  : <Button size="sm" variant="ghost" onClick={() => toggle.mutate(d)}>Reactivate</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(v) => !v && setConfirming(null)}
        title={`Deactivate ${confirming?.name ?? ""}?`}
        description="No one can pick it for new users or requisitions. People already in it and its history stay. You can reactivate it later."
        confirmLabel="Deactivate"
        pending={toggle.isPending}
        onConfirm={() => confirming && toggle.mutate(confirming)}
      />
    </>
  )
}
