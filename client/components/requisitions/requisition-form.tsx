"use client"

import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { CARD, FIELD, TEXTAREA } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { ApiError } from "@/lib/api/client"
import type { DraftBody } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"

const FIELDS = ["categoryId", "quantity", "specification", "purpose", "urgency", "neededBy", "replacesAssetTag"] as const
type Field = (typeof FIELDS)[number]

/** "quantity: At most 50 per requisition." → { quantity: "At most 50 per requisition." } */
export function fieldErrorFrom(err: unknown): Partial<Record<Field, string>> | null {
  if (!(err instanceof ApiError)) return null
  const m = /^(\w+): (.+)$/.exec(err.message)
  if (!m || !FIELDS.includes(m[1] as Field)) return null
  return { [m[1] as Field]: m[2] }
}

/** The fixed requisition form (D-08). Who is asking is filled in from the signed-in person. */
export function RequisitionForm({
  initial,
  busy,
  onSaveDraft,
  onSubmit,
  errors,
}: {
  initial?: Partial<DraftBody>
  busy: boolean
  onSaveDraft: (body: DraftBody) => void
  onSubmit: (body: DraftBody) => void
  errors: Partial<Record<Field, string>>
}) {
  const token = useToken()
  const { user } = useSession()
  const cats = useQuery({ queryKey: ["categories"], queryFn: () => api.categories(token) })
  const [f, setF] = useState({
    categoryId: initial?.categoryId ?? "",
    quantity: String(initial?.quantity ?? 1),
    specification: initial?.specification ?? "",
    purpose: initial?.purpose ?? "",
    urgency: initial?.urgency ?? "NORMAL",
    neededBy: initial?.neededBy ?? "",
    replacesAssetTag: initial?.replacesAssetTag ?? "",
  })
  const body = (): DraftBody => ({
    categoryId: f.categoryId,
    quantity: Number(f.quantity),
    specification: f.specification,
    purpose: f.purpose,
    urgency: f.urgency as "NORMAL" | "URGENT",
    neededBy: f.neededBy || null,
    replacesAssetTag: f.replacesAssetTag || null,
  })
  const err = (k: Field) => errors[k] && <p id={`${k}-error`} className="text-xs text-danger">{errors[k]}</p>
  const described = (k: Field) => (errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-error` } : {})

  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); onSubmit(body()) }}>
      <section className={`${CARD} grid gap-x-6 gap-y-2 p-4 text-sm sm:grid-cols-3`} aria-label="Requested by">
        <div><div className="text-xs text-ink-muted">Requested by</div><div className="font-medium">{user?.fullName}</div></div>
        <div><div className="text-xs text-ink-muted">ID Code</div><div className="font-mono">{user?.idCode}</div></div>
        <div><div className="text-xs text-ink-muted">Department</div><div>{user?.departmentName}</div></div>
      </section>

      <section className={`${CARD} grid gap-4 p-4 sm:grid-cols-2`}>
        <label className="grid gap-1 text-sm">
          What do you need?
          <select required className={FIELD} value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} {...described("categoryId")}>
            <option value="" disabled>Pick an item</option>
            {cats.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {err("categoryId")}
        </label>
        <label className="grid gap-1 text-sm">
          How many?
          <input required inputMode="numeric" className={FIELD} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value.replace(/\D/g, "") })} {...described("quantity")} />
          {err("quantity")}
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2">
          Specification
          <span className="text-xs text-ink-muted">Size, model, memory, colour: whatever matters for the job.</span>
          <textarea required rows={3} className={TEXTAREA} value={f.specification} onChange={(e) => setF({ ...f, specification: e.target.value })} {...described("specification")} />
          {err("specification")}
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2">
          Why is it needed?
          <textarea required rows={3} className={TEXTAREA} value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} {...described("purpose")} />
          {err("purpose")}
        </label>
        <fieldset className="grid gap-1 text-sm">
          <legend className="mb-1">Urgency</legend>
          <div className="flex gap-4">
            {(["NORMAL", "URGENT"] as const).map((u) => (
              <label key={u} className="flex min-h-11 items-center gap-2 md:min-h-8">
                <input type="radio" name="urgency" className="size-4 accent-brand-strong" checked={f.urgency === u} onChange={() => setF({ ...f, urgency: u })} />
                {u === "NORMAL" ? "Normal" : "Urgent"}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1 text-sm">
          Needed by (optional)
          <input type="date" className={FIELD} value={f.neededBy} onChange={(e) => setF({ ...f, neededBy: e.target.value })} {...described("neededBy")} />
          {err("neededBy")}
        </label>
        <label className="grid gap-1 text-sm">
          Replaces an item (optional)
          <input className={`${FIELD} font-mono`} placeholder="RG-AST-00017" value={f.replacesAssetTag} onChange={(e) => setF({ ...f, replacesAssetTag: e.target.value.toUpperCase() })} {...described("replacesAssetTag")} />
          {err("replacesAssetTag")}
        </label>
      </section>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>Submit requisition</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => onSaveDraft(body())}>Save draft</Button>
      </div>
    </form>
  )
}
