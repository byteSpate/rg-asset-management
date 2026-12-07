"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { use, useState } from "react"
import { toast } from "sonner"

import { Heading } from "@/components/ds/heading"
import { CARD, PageHeader, TEXTAREA } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime } from "@/lib/dates"
import { openBlob } from "@/lib/files"
import { cn } from "@/lib/utils"

/** One unit's QC check against its category checklist (D-25). Pass all, or fail with a reason. */
export default function QcUnitPage({ params }: { params: Promise<{ unitId: string }> }) {
  const { unitId } = use(params)
  const token = useToken()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ["qc-unit", unitId], queryFn: () => api.qcUnit(token, unitId) })
  const [answers, setAnswers] = useState<Record<string, boolean>>({})
  const [note, setNote] = useState("")
  const [failing, setFailing] = useState(false)

  const submit = useMutation({
    mutationFn: (result: "PASS" | "FAIL") => api.inspect(token, unitId, { checklist: q.data!.unit.checklist.map((item) => ({ item, ok: !!answers[item] })), result, note: note.trim() || null }),
    onSuccess: (r) => {
      toast.success(r.asset ? `Passed. Asset Tag ${r.asset.assetTag}` : "Failed. Procurement and the Store have been told.")
      qc.setQueryData(["qc-unit", unitId], { unit: r.unit })
      void qc.invalidateQueries({ queryKey: ["qc"] })
      void qc.invalidateQueries({ queryKey: ["waiting"] })
    },
    onError: toastError,
  })
  const label = useMutation({ mutationFn: (id: string) => api.assetLabelPdf(token, id), onSuccess: openBlob, onError: toastError })

  if (q.isError) return <div className={CARD}><LoadError what="this unit" onRetry={() => void q.refetch()} /></div>
  if (!q.data) return <div className={CARD}><LoadingRows rows={4} /></div>
  const u = q.data.unit
  const allOk = u.checklist.length > 0 && u.checklist.every((i) => answers[i])
  const last = u.inspections.at(-1)

  return (
    <>
      <PageHeader
        title={[u.itemName, u.brand, u.model].filter(Boolean).join(" · ")}
        subtitle={`${u.serialNumber ? `S/N ${u.serialNumber} · ` : ""}${u.grnNo} · received ${formatDateTime(u.receivedAt)}`}
        actions={<Button variant="outline" nativeButton={false} render={<Link href="/qc" />}>QC queue</Button>}
      />
      <p className="mb-4 max-w-prose text-sm text-ink-soft">{u.description}</p>

      {u.status !== "AWAITING_QC" ? (
        <div className={cn(CARD, "grid gap-3 p-4 text-sm", u.status === "PASSED" ? "border-success-line bg-success-tint" : "border-danger-line bg-danger-tint")} role="status">
          <p className="font-medium text-ink">{u.status === "PASSED" ? "Passed QC" : "Failed QC: returned to the vendor"}{last ? ` · ${last.inspectorName}, ${formatDateTime(last.inspectedAt)}` : ""}</p>
          {last?.note && <p className="text-ink-soft">{last.note}</p>}
          {u.asset && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-2xl font-semibold tracking-wide text-ink">{u.asset.assetTag}</span>
              <Button disabled={label.isPending} onClick={() => label.mutate(u.asset!.id)}>Print label</Button>
              <Link href={`/assets/${u.asset.id}`} className="inline-flex min-h-11 items-center text-brand-strong underline-offset-4 hover:underline">Open item</Link>
            </div>
          )}
        </div>
      ) : (
        <div className={`${CARD} grid max-w-2xl gap-4 p-4`}>
          <fieldset className="grid gap-2">
            <legend className="mb-1"><Heading level="card" as="h2">Checklist</Heading></legend>
            {u.checklist.map((item) => (
              <label key={item} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 text-sm has-[:checked]:border-success-line has-[:checked]:bg-success-tint">
                <input type="checkbox" className="size-5 accent-[var(--color-brand-strong)]" checked={!!answers[item]} onChange={(e) => setAnswers((a) => ({ ...a, [item]: e.target.checked }))} />
                <span className="flex-1">{item}</span>
                <span className="text-xs text-ink-muted">{answers[item] ? "OK" : "Not checked"}</span>
              </label>
            ))}
          </fieldset>
          {failing && (
            <label className="grid gap-1 text-sm">What is wrong with it?
              <textarea rows={3} className={TEXTAREA} value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="e.g. screen has dead pixels; keyboard key missing" />
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            {!failing ? (
              <>
                <Button disabled={!allOk || submit.isPending} onClick={() => submit.mutate("PASS")}>{submit.isPending ? "Saving…" : "Pass"}</Button>
                <Button variant="outline" className="text-danger hover:bg-danger-tint hover:text-danger" onClick={() => setFailing(true)}>Fail…</Button>
                {!allOk && <p className="self-center text-xs text-ink-muted">Tick every check to pass.</p>}
              </>
            ) : (
              <>
                <Button variant="destructive" disabled={note.trim().length < 3 || submit.isPending} onClick={() => submit.mutate("FAIL")}>{submit.isPending ? "Saving…" : "Fail and return to vendor"}</Button>
                <Button variant="outline" onClick={() => setFailing(false)}>Back</Button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
