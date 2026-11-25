"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { Heading } from "@/components/ds/heading"
import { CARD, FIELD } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { Condition } from "@/lib/api/types"
import { CONDITION_LABELS, CONDITIONS } from "@/lib/assets"
import { useToken } from "@/lib/auth/use-token"

type Reserved = { id: string; assetTag: string; name: string }

/** Step 8: the IT Officer hands each reserved item to the requester. The last one closes the requisition. */
export function HandoverPanel({ requisitionId, requester, items, canHandOver }: { requisitionId: string; requester: string; items: Reserved[]; canHandOver: boolean }) {
  return (
    <section className={`${CARD} grid gap-3 p-4 text-sm`} aria-labelledby="handover-h">
      <Heading level="card" as="h2" id="handover-h">{canHandOver ? `Hand over to ${requester}` : "Reserved from the store"}</Heading>
      <ul className="grid gap-3">
        {items.map((a) => <li key={a.id}>{canHandOver ? <HandoverRow requisitionId={requisitionId} item={a} /> : <><span className="font-mono">{a.assetTag}</span> {a.name}</>}</li>)}
      </ul>
    </section>
  )
}

function HandoverRow({ requisitionId, item }: { requisitionId: string; item: Reserved }) {
  const token = useToken()
  const qc = useQueryClient()
  const [condition, setCondition] = useState<Condition>("NEW")
  const [note, setNote] = useState("")
  const go = useMutation({
    mutationFn: () => api.handover(token, requisitionId, { assetId: item.id, conditionOut: condition, note: note.trim() || null }),
    onSuccess: () => {
      toast.success(`${item.assetTag} handed over. They've been asked to confirm.`)
      void qc.invalidateQueries({ queryKey: ["requisition", requisitionId] })
      void qc.invalidateQueries({ queryKey: ["waiting"] })
    },
    onError: toastError,
  })
  return (
    <div className="grid gap-2 rounded-lg border border-line p-3">
      <div><span className="font-mono font-medium">{item.assetTag}</span> <span className="text-ink-soft">{item.name}</span></div>
      <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-2">
        <label className="grid gap-1">Condition
          <select className={FIELD} value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
            {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABELS[c]}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Note (optional)
          <input className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. with charger and bag" />
        </label>
      </div>
      <Button className="justify-self-start" disabled={go.isPending} onClick={() => go.mutate()}>{go.isPending ? "Saving…" : "Hand over"}</Button>
    </div>
  )
}
