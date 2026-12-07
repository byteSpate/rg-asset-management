"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { use, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { Heading } from "@/components/ds/heading"
import { Img } from "@/components/ds/img"
import { CARD, FIELD, PageHeader, TEXTAREA } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { ReceiveBody, Receipt } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { formatDateTime } from "@/lib/dates"
import { openBlob, uploadSigned } from "@/lib/files"
import { formatBdt, parseAmount } from "@/lib/money"
import { parseInvoiceText, type ParsedInvoice } from "@/lib/ocr/parse-invoice"
import { cn } from "@/lib/utils"

type Unit = { serialNumber: string; brand: string; model: string }
type Field = "invoiceNo" | "invoiceDate" | "invoiceTotal" | `serial-${number}`
const EMPTY_UNIT: Unit = { serialNumber: "", brand: "", model: "" }

/** A field the scanner filled: outlined until the person edits it, so it gets checked (01 §4 step 6). */
const SCANNED = "border-info bg-info-tint"

export default function ReceivePage({ params }: { params: Promise<{ poId: string }> }) {
  const { poId } = use(params)
  const token = useToken()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ["receive-form", poId], queryFn: () => api.receiveForm(token, poId) })
  const order = q.data?.order

  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [invoiceNo, setInvoiceNo] = useState("")
  const [invoiceDate, setInvoiceDate] = useState("")
  const [invoiceTotal, setInvoiceTotal] = useState("")
  const [note, setNote] = useState("")
  // null = "everything outstanding"; units beyond what was typed are blank (no effect needed to seed them).
  const [chosenCount, setCount] = useState<number | null>(null)
  const [typed, setUnits] = useState<Unit[]>([])
  const count = Math.min(chosenCount ?? order?.outstanding ?? 0, order?.outstanding ?? 0)
  const units = useMemo(() => Array.from({ length: count }, (_, i) => typed[i] ?? EMPTY_UNIT), [count, typed])
  const [scanned, setScanned] = useState<Set<Field>>(new Set())
  const [ocr, setOcr] = useState<{ rawText: string; extracted: ParsedInvoice; durationMs: number } | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [saved, setSaved] = useState<Receipt | null>(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const touched = (f: Field) => setScanned((s) => { if (!s.has(f)) return s; const n = new Set(s); n.delete(f); return n })
  const resize = (n: number) => setCount(n)
  /** Edits unit i, filling earlier blanks so indexes line up with what is shown. */
  const editUnits = (fn: (all: Unit[]) => Unit[]) => setUnits(fn(units.map((u) => ({ ...u }))))
  const pick = (f: File | null) => {
    setFile(f)
    setPreview(f ? URL.createObjectURL(f) : null)
    setOcr(null)
  }

  const read = useMutation({
    mutationFn: async () => {
      const { runOcr } = await import("@/lib/ocr/run-ocr")
      setProgress(0)
      return runOcr(file!, setProgress)
    },
    onSuccess: ({ text, durationMs }) => {
      setProgress(null)
      const p = parseInvoiceText(text, { quantity: count })
      const filled = new Set<Field>()
      if (p.invoiceNo) { setInvoiceNo(p.invoiceNo); filled.add("invoiceNo") }
      if (p.invoiceDate) { setInvoiceDate(p.invoiceDate); filled.add("invoiceDate") }
      if (p.total !== undefined && order?.total !== undefined) { setInvoiceTotal(String(p.total)); filled.add("invoiceTotal") }
      editUnits((u) => u.map((unit, i) => {
        const s = p.serials[i]
        if (!s || unit.serialNumber) return unit
        filled.add(`serial-${i}`)
        return { ...unit, serialNumber: s }
      }))
      setScanned(filled)
      setOcr({ rawText: text, extracted: p, durationMs })
      toast.success(filled.size ? `Filled ${filled.size} field${filled.size === 1 ? "" : "s"}. Check each one against the invoice.` : "Couldn't read any fields. Type them in.")
    },
    onError: (err) => { setProgress(null); toastError(err) },
  })

  const save = useMutation({
    mutationFn: async () => {
      const invoice = file && order?.mediaConfigured ? await uploadSigned(token, "INVOICE", poId, file) : null
      const body: ReceiveBody = {
        invoiceNo: invoiceNo.trim() || null,
        invoiceDate: invoiceDate || null,
        invoiceTotal: parseAmount(invoiceTotal) ?? null,
        invoice,
        ocr: ocr ? { rawText: ocr.rawText, extracted: { ...ocr.extracted }, durationMs: ocr.durationMs } : null,
        note: note.trim() || null,
        units: units.map((u) => ({ serialNumber: u.serialNumber.trim() || null, brand: u.brand.trim() || null, model: u.model.trim() || null })),
      }
      return api.receive(token, poId, body)
    },
    onSuccess: ({ receipt }) => {
      setSaved(receipt)
      toast.success(`${receipt.grnNo} recorded. QC has been told.`)
      void qc.invalidateQueries({ queryKey: ["receive-form", poId] })
      void qc.invalidateQueries({ queryKey: ["receiving"] })
      void qc.invalidateQueries({ queryKey: ["waiting"] })
      setFile(null); setPreview(null); setOcr(null); setScanned(new Set()); setInvoiceNo(""); setInvoiceDate(""); setInvoiceTotal(""); setNote(""); setCount(null); setUnits([])
    },
    onError: toastError,
  })
  const labels = useMutation({ mutationFn: (id: string) => api.receiptLabelsPdf(token, id), onSuccess: openBlob, onError: toastError })

  const photoMissing = !!order?.mediaConfigured && !file
  const totalBad = parseAmount(invoiceTotal) === undefined
  const ready = useMemo(() => units.length > 0 && (!order?.requiresSerial || units.every((u) => u.serialNumber.trim())) && !photoMissing && !totalBad, [units, order, photoMissing, totalBad])

  if (q.isError) return <div className={CARD}><LoadError what="this purchase order" onRetry={() => void q.refetch()} /></div>
  if (!order) return <div className={CARD}><LoadingRows rows={5} /></div>

  return (
    <>
      <PageHeader
        title={`Receive ${order.poNo}`}
        subtitle={`${order.itemName} · ${order.outstanding} of ${order.quantity} still to come${order.vendorName ? ` · ${order.vendorName}` : ""}`}
        actions={<Button variant="outline" nativeButton={false} render={<Link href="/receiving" />}>All deliveries</Button>}
      />

      {saved && (
        <div role="status" className="mb-4 rounded-xl border border-success-line bg-success-tint p-4 text-sm">
          <p className="font-medium text-ink"><span className="font-mono">{saved.grnNo}</span> recorded: {saved.units.length} unit{saved.units.length === 1 ? "" : "s"} waiting for QC.</p>
          <p className="mt-1 text-ink-soft">Tag labels can be printed from the list below once QC passes them.</p>
        </div>
      )}

      {order.outstanding === 0 ? (
        <div className={`${CARD} p-6 text-sm text-ink-soft`}>Everything on this PO has arrived. If QC fails a unit, it comes back here for the replacement.</div>
      ) : (
        <form className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate() }}>
          <div className="grid min-w-0 gap-4">
            <section className={`${CARD} grid gap-3 p-4`} aria-labelledby="invoice-h">
              <Heading level="card" as="h2" id="invoice-h">Invoice</Heading>
              <label className="grid gap-1 text-sm">
                Photo of the invoice{order.mediaConfigured ? "" : " (optional: file storage isn't set up on this server)"}
                <input type="file" accept="image/*" capture="environment" className="text-sm file:mr-3 file:h-11 file:rounded-lg file:border file:border-line file:bg-surface file:px-4 file:text-sm md:file:h-9" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
              </label>
              {preview && (
                <div className="flex flex-wrap items-start gap-3">
                  <Img src={preview} alt="The invoice photo" width={224} height={224} className="h-56 w-56 rounded-lg border border-line bg-surface-sunken object-contain" />
                  <div className="grid gap-2">
                    <Button type="button" variant="outline" disabled={read.isPending} onClick={() => read.mutate()}>
                      {read.isPending ? `Reading… ${progress !== null ? Math.round(progress * 100) : 0}%` : "Read the invoice"}
                    </Button>
                    <p className="max-w-56 text-xs text-ink-muted">Fills what it can read. Blue fields came from the photo: check each against the paper.</p>
                  </div>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-sm">Invoice no.
                  <input className={cn(FIELD, scanned.has("invoiceNo") && SCANNED)} value={invoiceNo} onChange={(e) => { setInvoiceNo(e.target.value); touched("invoiceNo") }} />
                </label>
                <label className="grid gap-1 text-sm">Invoice date
                  <input type="date" className={cn(FIELD, scanned.has("invoiceDate") && SCANNED)} value={invoiceDate} onChange={(e) => { setInvoiceDate(e.target.value); touched("invoiceDate") }} />
                </label>
                {order.total !== undefined && (
                  <label className="grid gap-1 text-sm">Invoice total (BDT)
                    <input inputMode="decimal" aria-invalid={totalBad || undefined} className={cn(FIELD, "tabular-nums", scanned.has("invoiceTotal") && SCANNED, totalBad && "border-danger")} value={invoiceTotal} onChange={(e) => { setInvoiceTotal(e.target.value); touched("invoiceTotal") }} />
                    {totalBad ? <span className="text-xs text-danger">Write the amount in numbers, e.g. 125000</span> : <span className="text-xs text-ink-muted">PO total {formatBdt(order.total)}</span>}
                  </label>
                )}
              </div>
            </section>

            <section className={`${CARD} grid gap-3 p-4`} aria-labelledby="units-h">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <Heading level="card" as="h2" id="units-h">Units in this delivery</Heading>
                <label className="flex items-center gap-2 text-sm">How many arrived?
                  <select className={`${FIELD} w-20`} value={count} onChange={(e) => resize(Number(e.target.value))}>
                    {Array.from({ length: order.outstanding }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              </div>
              <ol className="grid gap-3">
                {units.map((u, i) => (
                  <li key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[2rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
                    <span className="font-mono text-xs text-ink-muted sm:pb-2.5">#{i + 1}</span>
                    <label className="grid gap-1 text-sm">Serial no.{order.requiresSerial ? "" : " (if any)"}
                      <input className={cn(FIELD, "font-mono", scanned.has(`serial-${i}`) && SCANNED)} required={order.requiresSerial} autoCapitalize="characters" value={u.serialNumber}
                        onChange={(e) => { const v = e.target.value; editUnits((all) => all.map((x, j) => (j === i ? { ...x, serialNumber: v } : x))); touched(`serial-${i}`) }} />
                    </label>
                    <label className="grid gap-1 text-sm">Brand
                      <input className={FIELD} value={u.brand} onChange={(e) => { const v = e.target.value; editUnits((all) => all.map((x, j) => (j === i ? { ...x, brand: v } : x))) }} />
                    </label>
                    <label className="grid gap-1 text-sm">Model
                      <input className={FIELD} value={u.model} onChange={(e) => { const v = e.target.value; editUnits((all) => all.map((x, j) => (j === i ? { ...x, model: v } : x))) }} />
                    </label>
                  </li>
                ))}
              </ol>
              {units.length > 1 && (
                <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => editUnits((all) => all.map((x) => ({ ...x, brand: all[0]!.brand, model: all[0]!.model })))}>
                  Copy brand and model from #1 to all
                </Button>
              )}
              <label className="grid gap-1 text-sm">Note (optional)
                <textarea rows={2} className={TEXTAREA} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. one box dented" />
              </label>
            </section>
          </div>

          <aside className={`${CARD} grid content-start gap-3 p-4 lg:sticky lg:top-4`}>
            <p className="text-sm text-ink-soft">{order.description}</p>
            {order.requisitionRef && <p className="text-xs text-ink-muted">For <Link className="font-mono text-brand-strong underline-offset-4 hover:underline" href={`/requisitions/${order.requisitionId}`}>{order.requisitionRef}</Link></p>}
            <Button type="submit" disabled={!ready || save.isPending}>{save.isPending ? "Saving…" : `Record ${units.length} unit${units.length === 1 ? "" : "s"}`}</Button>
            {photoMissing && <p className="text-xs text-ink-muted">Add the invoice photo first.</p>}
            {!photoMissing && order.requiresSerial && !units.every((u) => u.serialNumber.trim()) && <p className="text-xs text-ink-muted">Each unit needs its serial number.</p>}
          </aside>
        </form>
      )}

      {order.receipts.length > 0 && (
        <section className={`${CARD} mt-4`} aria-labelledby="past-h">
          <div className="px-4 pt-4"><Heading level="card" as="h2" id="past-h">Deliveries so far</Heading></div>
          <ul className="divide-y divide-line">
            {order.receipts.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="font-mono font-medium">{r.grnNo}</span>
                <span className="flex-1 text-ink-muted">{formatDateTime(r.receivedAt)} · {r.units} unit{r.units === 1 ? "" : "s"}</span>
                <Button size="sm" variant="outline" disabled={labels.isPending} onClick={() => labels.mutate(r.id)}>Print labels</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
