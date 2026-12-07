"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"

import { SunArc } from "@/components/brand/brand"
import { Heading } from "@/components/ds/heading"
import { CARD, FIELD, TEXTAREA } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { Requisition } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"
import { formatDate } from "@/lib/dates"
import { formatBdt } from "@/lib/money"
import { canOpen } from "@/lib/nav"
import { cn } from "@/lib/utils"

const num = (s: string) => (s.trim() === "" ? null : Number(s))

/** Quotations for one requisition: record, compare side by side, choose, approve (01-product-design §4 steps 4a–4b). */
export function QuotationsPanel({ r }: { r: Requisition }) {
  const token = useToken()
  const { permissions } = useSession()
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ["quotations", r.id], queryFn: () => api.quotations(token, r.id) })
  const vendors = useQuery({ queryKey: ["vendors", "active"], queryFn: () => api.vendors(token), enabled: r.can.manageQuotes })
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [f, setF] = useState({ vendorId: "", unitPrice: "", otherCharges: "0", deliveryDays: "", warrantyMonths: "", validUntil: "", notes: "" })
  const [choosing, setChoosing] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["quotations", r.id] })
    void qc.invalidateQueries({ queryKey: ["requisition", r.id] })
    void qc.invalidateQueries({ queryKey: ["waiting"] })
  }
  const add = useMutation({
    mutationFn: () => {
      const body = {
        vendorId: f.vendorId, unitPrice: Number(f.unitPrice), quantity: r.quantity, otherCharges: Number(f.otherCharges || 0),
        deliveryDays: num(f.deliveryDays), warrantyMonths: num(f.warrantyMonths), validUntil: f.validUntil || null, notes: f.notes || null,
      }
      return editingId ? api.updateQuotation(token, editingId, body) : api.addQuotation(token, r.id, body)
    },
    onSuccess: () => { toast.success(editingId ? "Quotation updated" : "Quotation recorded"); setAdding(false); setEditingId(null); setF({ vendorId: "", unitPrice: "", otherCharges: "0", deliveryDays: "", warrantyMonths: "", validUntil: "", notes: "" }); refresh() },
    onError: toastError,
  })
  const choose = useMutation({
    mutationFn: (id: string) => api.selectQuotation(token, id, note),
    onSuccess: () => { toast.success("Chosen"); setChoosing(null); setNote(""); refresh() },
    onError: toastError,
  })
  const submit = useMutation({ mutationFn: () => api.submitQuotations(token, r.id), onSuccess: () => { toast.success("Sent to the IT Manager for approval"); refresh() }, onError: toastError })
  const decide = useMutation({
    mutationFn: (approve: boolean) => api.quotationDecision(token, r.id, { approve, note: note.trim() || undefined }),
    onSuccess: (_d, approve) => { toast.success(approve ? "Approved. The draft PO is ready for Procurement." : "Sent back to Procurement"); setNote(""); refresh() },
    onError: toastError,
  })

  const quotes = list.data?.quotations ?? []
  const cheapestId = list.data?.cheapestId ?? null
  const showPrices = quotes.length > 0 && quotes[0]!.totalPrice !== undefined
  const waitingForMe = r.can.manageQuotes || r.can.approveQuote

  return (
    <section className={`${CARD} min-w-0`} aria-labelledby="quotes">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <Heading level="card" id="quotes" className="flex items-center gap-2">{waitingForMe && <SunArc />}Quotations</Heading>
        {r.purchaseOrder && (canOpen(`/purchase-orders/${r.purchaseOrder.id}`, permissions)
          ? <Link href={`/purchase-orders/${r.purchaseOrder.id}`} className="ml-auto font-mono text-sm text-brand-strong underline-offset-4 hover:underline">{r.purchaseOrder.poNo}</Link>
          : <span className="ml-auto font-mono text-sm text-ink-muted">{r.purchaseOrder.poNo}</span>)}
      </div>

      {list.isPending ? <p className="px-4 py-6 text-sm text-ink-muted">Loading…</p> : quotes.length === 0 ? (
        <p className="px-4 py-6 text-sm text-ink-muted">{r.can.manageQuotes ? "No quotations yet. Record each vendor's offer below." : "No quotations yet."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="text-left text-xs text-ink-muted"><tr>
              <th className="px-4 py-2 font-medium">Vendor</th>
              {showPrices && <><th className="px-4 py-2 text-right font-medium">Unit price</th><th className="px-4 py-2 text-right font-medium">Other</th><th className="px-4 py-2 text-right font-medium">Total</th></>}
              <th className="px-4 py-2 font-medium">Delivery</th><th className="px-4 py-2 font-medium">Warranty</th><th className="px-4 py-2 font-medium">Valid until</th><th className="px-4 py-2" />
            </tr></thead>
            <tbody>
              {quotes.map((q) => (
                <tr key={q.id} className={cn("border-t border-line align-top", q.id === cheapestId && "bg-brand-tint")}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-ink">{q.vendor?.name ?? "Vendor hidden"}</div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {q.id === cheapestId && <span className="font-semibold text-brand-strong">Lowest total</span>}
                      {q.isSelected && <span className="rounded-full bg-ink px-2 font-semibold text-surface">Chosen</span>}
                    </div>
                    {q.isSelected && q.selectionNote && <div className="text-xs text-ink-muted">“{q.selectionNote}”</div>}
                  </td>
                  {showPrices && <>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">{formatBdt(q.unitPrice!)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">{formatBdt(q.otherCharges!)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">{formatBdt(q.totalPrice!)}</td>
                  </>}
                  <td className="px-4 py-2.5 whitespace-nowrap">{q.deliveryDays !== null ? `${q.deliveryDays} days` : "—"}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{q.warrantyMonths !== null ? `${q.warrantyMonths} months` : "—"}</td>
                  <td className="px-4 py-2.5">{q.validUntil ? formatDate(q.validUntil) : "—"}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    {r.can.manageQuotes && !q.isSelected && <>
                      <Button size="sm" variant="ghost" onClick={() => {
                        setEditingId(q.id)
                        setF({ vendorId: q.vendor?.id ?? "", unitPrice: q.unitPrice ?? "", otherCharges: q.otherCharges ?? "0", deliveryDays: q.deliveryDays?.toString() ?? "", warrantyMonths: q.warrantyMonths?.toString() ?? "", validUntil: q.validUntil ?? "", notes: q.notes ?? "" })
                        setAdding(true)
                      }}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => { setChoosing(q.id); setNote("") }}>Choose this one</Button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {choosing && (
        <form className="grid gap-2 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); choose.mutate(choosing) }}>
          <label className="grid gap-1 text-sm">Why this one? (the IT Manager reads it)<input className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lowest total, 7-day delivery" /></label>
          <div className="flex gap-2"><Button type="submit" disabled={choose.isPending || note.trim().length < 3}>Choose</Button><Button type="button" variant="outline" onClick={() => setChoosing(null)}>Close</Button></div>
        </form>
      )}

      {r.can.manageQuotes && (
        <div className="grid gap-3 border-t border-line p-4">
          {adding ? (
            <form className="grid gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); add.mutate() }} aria-label={editingId ? "Edit quotation" : "Record a quotation"}>
              <label className="grid gap-1 text-sm md:col-span-3">Vendor
                <select required className={FIELD} value={f.vendorId} onChange={(e) => setF({ ...f, vendorId: e.target.value })}>
                  <option value="" disabled>Pick from the vendor list</option>
                  {vendors.data?.vendors.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.code})</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm">Unit price (৳)<input required inputMode="decimal" className={FIELD} value={f.unitPrice} onChange={(e) => setF({ ...f, unitPrice: e.target.value.replace(/[^\d.]/g, "") })} /></label>
              <label className="grid gap-1 text-sm">Quantity<input disabled className={FIELD} value={r.quantity} /></label>
              <label className="grid gap-1 text-sm">Other charges (৳)<input inputMode="decimal" className={FIELD} value={f.otherCharges} onChange={(e) => setF({ ...f, otherCharges: e.target.value.replace(/[^\d.]/g, "") })} /></label>
              <label className="grid gap-1 text-sm">Delivery (days)<input inputMode="numeric" className={FIELD} value={f.deliveryDays} onChange={(e) => setF({ ...f, deliveryDays: e.target.value.replace(/\D/g, "") })} /></label>
              <label className="grid gap-1 text-sm">Warranty (months)<input inputMode="numeric" className={FIELD} value={f.warrantyMonths} onChange={(e) => setF({ ...f, warrantyMonths: e.target.value.replace(/\D/g, "") })} /></label>
              <label className="grid gap-1 text-sm">Valid until<input type="date" className={FIELD} value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} /></label>
              <label className="grid gap-1 text-sm md:col-span-3">Notes<textarea rows={2} className={TEXTAREA} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
              {f.unitPrice && <p className="text-sm text-ink-body md:col-span-3">Total: <strong className="tabular-nums">{formatBdt(Number(f.unitPrice) * r.quantity + Number(f.otherCharges || 0))}</strong></p>}
              <div className="flex gap-2 md:col-span-3"><Button type="submit" disabled={add.isPending}>{editingId ? "Save changes" : "Save quotation"}</Button><Button type="button" variant="outline" onClick={() => { setAdding(false); setEditingId(null) }}>Close</Button></div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => { setEditingId(null); setF({ vendorId: "", unitPrice: "", otherCharges: "0", deliveryDays: "", warrantyMonths: "", validUntil: "", notes: "" }); setAdding(true) }}>Record a quotation</Button>
              <Button disabled={submit.isPending || !quotes.some((q) => q.isSelected)} onClick={() => submit.mutate()}>Send choice for approval</Button>
            </div>
          )}
        </div>
      )}

      {r.can.approveQuote && (
        <div className="grid gap-3 border-t border-line p-4">
          <label className="grid gap-1 text-sm">Note (needed to send back)<textarea rows={2} className={TEXTAREA} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={decide.isPending} onClick={() => decide.mutate(true)}>Approve choice</Button>
            <Button variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" disabled={decide.isPending || note.trim().length < 3} onClick={() => decide.mutate(false)}>Send back</Button>
          </div>
        </div>
      )}
    </section>
  )
}
