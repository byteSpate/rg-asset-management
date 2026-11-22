"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"

export default function DepartmentsPage() {
  const token = useToken()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ["departments", "all"], queryFn: () => api.departments(token, true) })
  const [code, setCode] = useState("")
  const [name, setName] = useState("")
  const refresh = () => void qc.invalidateQueries({ queryKey: ["departments"] })
  const create = useMutation({ mutationFn: () => api.createDepartment(token, { code, name }), onSuccess: () => { setCode(""); setName(""); refresh() }, onError: toastError })
  const toggle = useMutation({ mutationFn: (d: { id: string; isActive: boolean }) => api.updateDepartment(token, d.id, { isActive: !d.isActive }), onSuccess: refresh, onError: toastError })

  return (
    <>
      <PageHeader title="Departments" subtitle="Requisitions are checked by reviewers in the requester's department." />
      <form className={`${CARD} mb-4 grid gap-2 p-4 sm:grid-cols-[8rem_1fr_auto]`} onSubmit={(e) => { e.preventDefault(); create.mutate() }}>
        <input required aria-label="Code" placeholder="Code (e.g. SALES)" className={FIELD} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <input required aria-label="Name" placeholder="Name" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={create.isPending}>Add department</Button>
      </form>
      <ul className={`${CARD} divide-y divide-line`}>
        {data?.departments.map((d) => (
          <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="w-24 font-medium tabular-nums">{d.code}</span>
            <span className="flex-1">{d.name}{!d.isActive && <span className="ml-2 text-xs text-ink-muted">(inactive)</span>}</span>
            <Button size="sm" variant="ghost" onClick={() => toggle.mutate(d)}>{d.isActive ? "Deactivate" : "Reactivate"}</Button>
          </li>
        ))}
      </ul>
    </>
  )
}
