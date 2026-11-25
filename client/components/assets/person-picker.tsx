"use client"

import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { FIELD } from "@/components/shell/page"
import { api } from "@/lib/api/app"
import { useToken } from "@/lib/auth/use-token"
import { useDebounced } from "@/lib/use-debounced"
import { cn } from "@/lib/utils"

export type Person = { id: string; fullName: string; idCode: string; department: string }

/** Find an active person by name or ID Code (two letters or more). */
export function PersonPicker({ value, onChange, label = "Give it to" }: { value: Person | null; onChange: (p: Person | null) => void; label?: string }) {
  const token = useToken()
  const [q, setQ] = useState("")
  const term = useDebounced(q.trim(), 250)
  const found = useQuery({ queryKey: ["people", term], queryFn: () => api.people(token, term), enabled: term.length >= 2 })
  if (value) {
    return (
      <div className="grid gap-1 text-sm">
        {label}
        <div className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-line bg-surface-sunken px-3">
          <span>{value.fullName} <span className="font-mono text-xs text-ink-muted">{value.idCode}</span> · <span className="text-ink-muted">{value.department}</span></span>
          <button type="button" className="min-h-11 px-2 text-brand-strong underline-offset-4 hover:underline" onClick={() => onChange(null)}>Change</button>
        </div>
      </div>
    )
  }
  return (
    <div className="grid gap-1 text-sm">
      <label className="grid gap-1">{label}
        <input className={FIELD} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or ID Code" autoComplete="off" />
      </label>
      {term.length >= 2 && (
        <ul className="max-h-56 overflow-y-auto rounded-lg border border-line" aria-label="Matching people">
          {found.isPending ? <li className="px-3 py-2 text-ink-muted">Searching…</li> : (found.data?.people ?? []).length === 0 ? <li className="px-3 py-2 text-ink-muted">Nobody active matches.</li> : found.data!.people.map((p) => (
            <li key={p.id}>
              <button type="button" className={cn("flex min-h-11 w-full items-center gap-2 px-3 text-left hover:bg-surface-hover")} onClick={() => onChange(p)}>
                <span className="flex-1">{p.fullName} <span className="font-mono text-xs text-ink-muted">{p.idCode}</span></span>
                <span className="text-xs text-ink-muted">{p.department}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
