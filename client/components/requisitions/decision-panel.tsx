"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { SunArc } from "@/components/brand/brand"
import { Heading } from "@/components/ds/heading"
import { ConfirmDialog } from "@/components/shell/confirm-dialog"
import { CARD, TEXTAREA } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { Requisition } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { decisionOptions } from "@/lib/requisitions"
import { cn } from "@/lib/utils"

function NoteField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <textarea rows={2} className={TEXTAREA} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

/** The action this person can take now, from the server's `can` flags. */
export function DecisionPanel({ r }: { r: Requisition }) {
  const token = useToken()
  const qc = useQueryClient()
  const [note, setNote] = useState("")
  const [mode, setMode] = useState<"FROM_STORE" | "PURCHASE" | "REJECT" | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const done = (msg: string) => () => {
    toast.success(msg)
    setNote("")
    setMode(null)
    void qc.invalidateQueries({ queryKey: ["requisition", r.id] })
    void qc.invalidateQueries({ queryKey: ["requisitions"] })
    void qc.invalidateQueries({ queryKey: ["waiting"] })
  }

  const available = useQuery({
    queryKey: ["available-assets", r.category.id],
    queryFn: () => api.availableAssets(token, r.category.id),
    enabled: r.can.itDecide,
  })
  const dept = useMutation({
    mutationFn: (approve: boolean) => api.deptDecision(token, r.id, { approve, note: note.trim() || undefined }),
    onSuccess: (_d, approve) => done(approve ? "Approved and sent to the IT Manager" : "Rejected")(),
    onError: toastError,
  })
  const it = useMutation({
    mutationFn: () => api.itDecision(token, r.id, { decision: mode!, assetIds: mode === "FROM_STORE" ? picked : undefined, note: note.trim() || undefined }),
    onSuccess: done(mode === "REJECT" ? "Rejected" : mode === "FROM_STORE" ? "Reserved from the store" : "Sent to Procurement for quotations"),
    onError: toastError,
  })

  if (r.can.deptDecide) {
    return (
      <section className={`${CARD} grid gap-3 p-4`} aria-labelledby="decide">
        <Heading level="card" id="decide" className="flex items-center gap-2"><SunArc />Your department check</Heading>
        <NoteField label="Note (needed to reject)" value={note} onChange={setNote} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={dept.isPending} onClick={() => dept.mutate(true)}>Approve</Button>
          <Button variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" disabled={dept.isPending || note.trim().length < 3} onClick={() => dept.mutate(false)}>Reject</Button>
        </div>
      </section>
    )
  }

  if (r.can.itDecide) {
    const free = available.data?.assets ?? []
    const opts = decisionOptions({ available: free.length, quantity: r.quantity })
    const choice = (value: typeof mode, title: string, hint: string, enabled: boolean) => (
      <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-line p-3 text-sm", mode === value && "border-brand-strong bg-brand-tint", !enabled && "cursor-not-allowed opacity-60")}>
        <input type="radio" name="it-decision" className="mt-0.5 size-4 accent-brand-strong" disabled={!enabled} checked={mode === value} onChange={() => { setMode(value); setPicked([]) }} />
        <span><span className="font-medium text-ink">{title}</span><span className="block text-ink-muted">{hint}</span></span>
      </label>
    )
    const ready = mode === "PURCHASE" || (mode === "REJECT" && note.trim().length >= 3) || (mode === "FROM_STORE" && picked.length === r.quantity)
    return (
      <section className={`${CARD} grid gap-3 p-4`} aria-labelledby="decide">
        <Heading level="card" id="decide" className="flex items-center gap-2"><SunArc />Your decision</Heading>
        <div className="grid gap-2">
          {choice("FROM_STORE", "Give from the store", available.isPending ? "Checking the store…" : `${free.length} free in the store, ${r.quantity} needed.`, opts.fromStore)}
          {choice("PURCHASE", "Buy it", "Procurement collects quotations from the vendor list.", opts.purchase)}
          {choice("REJECT", "Reject", "The requester sees your reason.", opts.reject)}
        </div>
        {mode === "FROM_STORE" && (
          <fieldset className="grid gap-1 text-sm">
            <legend className="mb-1">Pick {r.quantity} unit{r.quantity === 1 ? "" : "s"} to reserve</legend>
            {free.map((a) => (
              <label key={a.id} className="flex min-h-11 items-center gap-2 md:min-h-8">
                <input
                  type="checkbox" className="size-4 accent-brand-strong" checked={picked.includes(a.id)}
                  disabled={!picked.includes(a.id) && picked.length >= r.quantity}
                  onChange={() => setPicked((p) => (p.includes(a.id) ? p.filter((x) => x !== a.id) : [...p, a.id]))}
                />
                <span className="font-mono">{a.assetTag}</span> {a.name}{a.serialNumber ? <span className="text-ink-muted"> · {a.serialNumber}</span> : null}
              </label>
            ))}
          </fieldset>
        )}
        {mode && <NoteField label={mode === "REJECT" ? "Reason (the requester sees it)" : "Note (optional)"} value={note} onChange={setNote} />}
        <div><Button disabled={!ready || it.isPending} onClick={() => it.mutate()}>Confirm decision</Button></div>
      </section>
    )
  }

  return null
}

/** Cancel, for the requester before the IT decision, or for the IT Manager after it (with a reason). */
export function CancelAction({ r, onDone }: { r: { id: string; can: { cancel: boolean; cancelNeedsNote?: boolean } }; onDone: () => void }) {
  const token = useToken()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const cancel = useMutation({
    mutationFn: () => api.cancelRequisition(token, r.id, note.trim() || undefined),
    onSuccess: () => { toast.success("Requisition cancelled"); setOpen(false); onDone() },
    onError: toastError,
  })
  if (!r.can.cancel) return null
  const needsNote = !!r.can.cancelNeedsNote
  return (
    <>
      <Button variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" onClick={() => setOpen(true)}>Cancel requisition</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Cancel this requisition?"
        description={needsNote ? "Write the reason below. The requester sees it, and any reserved items go back to the store." : "It stops here and can't be restarted. You can write a new one later."}
        confirmLabel="Cancel requisition"
        dismissLabel="Keep it"
        pending={cancel.isPending || (needsNote && note.trim().length < 3)}
        onConfirm={() => cancel.mutate()}
      >
        {needsNote && <NoteField label="Reason for cancelling" value={note} onChange={setNote} />}
      </ConfirmDialog>
    </>
  )
}
