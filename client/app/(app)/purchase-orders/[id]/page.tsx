"use client"

import { RiDownload2Line, RiErrorWarningLine } from "@remixicon/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { use, useState } from "react"
import { toast } from "sonner"

import { SunArc } from "@/components/brand/brand"
import { Heading } from "@/components/ds/heading"
import { ConfirmDialog } from "@/components/shell/confirm-dialog"
import { CARD, FIELD, PageHeader, TEXTAREA } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { PurchaseOrder } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { formatDate, formatDateTime } from "@/lib/dates"
import { formatBdt } from "@/lib/money"
import { PO_STATUS_LABELS } from "@/lib/purchase-orders"

function Preview({ po }: { po: PurchaseOrder }) {
  return (
    <article className="space-y-4 p-5 text-sm text-ink-body md:p-8" aria-label="Purchase order">
      <div className="flex flex-wrap justify-between gap-2">
        <div>PO No: <span className="font-mono font-medium text-ink">{po.poNo}</span></div>
        <div>Date: {formatDate(po.createdAt)}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-line p-3">
          <div className="text-xs font-medium text-ink-muted">Vendor</div>
          <div className="font-medium text-ink">{po.vendor.name} <span className="font-mono text-xs">({po.vendor.code})</span></div>
          {po.vendor.contactPerson && <div>Attn: {po.vendor.contactPerson}</div>}
          {po.vendor.address && <div className="whitespace-pre-line">{po.vendor.address}</div>}
          <div>{po.vendor.email}</div>
        </div>
        <div className="rounded-lg border border-line p-3">
          <div className="text-xs font-medium text-ink-muted">Deliver to</div>
          <div className="whitespace-pre-line">{po.deliveryAddress}</div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem]">
          <thead className="text-left text-xs text-ink-muted"><tr><th className="py-2 font-medium">Item</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Unit price</th><th className="py-2 text-right font-medium">Amount</th></tr></thead>
          <tbody>
            {po.lines.map((l, i) => (
              <tr key={i} className="border-t border-line"><td className="py-2">{l.description}</td><td className="py-2 text-right tabular-nums">{l.quantity}</td><td className="py-2 text-right whitespace-nowrap tabular-nums">{formatBdt(l.unitPrice)}</td><td className="py-2 text-right whitespace-nowrap tabular-nums">{formatBdt(l.lineTotal)}</td></tr>
            ))}
            <tr className="border-t border-line"><td colSpan={3} className="py-2 text-right text-ink-muted">Subtotal</td><td className="py-2 text-right tabular-nums">{formatBdt(po.subtotal)}</td></tr>
            <tr><td colSpan={3} className="py-1 text-right text-ink-muted">Other charges</td><td className="py-1 text-right tabular-nums">{formatBdt(po.otherCharges)}</td></tr>
            <tr className="border-t border-line font-semibold text-ink"><td colSpan={3} className="py-2 text-right">Total (BDT)</td><td className="py-2 text-right tabular-nums">{formatBdt(po.total)}</td></tr>
          </tbody>
        </table>
      </div>
      {po.terms && <div><div className="text-xs font-medium text-ink-muted">Terms</div><p className="whitespace-pre-line">{po.terms}</p></div>}
      <p className="text-ink-muted">{po.approvedByName ? `Approved by ${po.approvedByName}${po.approvedAt ? ` on ${formatDateTime(po.approvedAt)}` : ""}` : "Not approved yet"}</p>
    </article>
  )
}

export default function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const token = useToken()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ["purchase-order", id], queryFn: () => api.purchaseOrder(token, id) })
  const [edit, setEdit] = useState<{ deliveryAddress: string; terms: string } | null>(null)
  const [note, setNote] = useState("")
  const [confirmSend, setConfirmSend] = useState(false)
  const [resendOpen, setResendOpen] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["purchase-order", id] })
    void qc.invalidateQueries({ queryKey: ["purchase-orders"] })
    void qc.invalidateQueries({ queryKey: ["waiting"] })
  }
  const ok = (msg: string) => () => { toast.success(msg); setNote(""); refresh() }

  const save = useMutation({ mutationFn: () => api.updatePurchaseOrder(token, id, { deliveryAddress: edit!.deliveryAddress, terms: edit!.terms || null }), onSuccess: () => { setEdit(null); ok("Saved")() }, onError: toastError })
  const submit = useMutation({ mutationFn: () => api.submitPurchaseOrder(token, id), onSuccess: ok("Sent to the IT Manager for approval"), onError: toastError })
  const approve = useMutation({
    mutationFn: () => api.decidePurchaseOrder(token, id, { approve: true }),
    onSuccess: ({ purchaseOrder }) => {
      setConfirmSend(false)
      if (purchaseOrder.sendStatus === "FAILED") toast.error("Approved, but the email did not go out. Use Retry sending.")
      else if (purchaseOrder.sendStatus === "LOGGED") toast.success("Approved. Email is switched off on this server, so the send was only recorded.")
      else toast.success(`Approved and emailed to ${purchaseOrder.vendor.email}`)
      refresh()
    },
    onError: (e) => { setConfirmSend(false); toastError(e) },
  })
  const sendBack = useMutation({ mutationFn: () => api.decidePurchaseOrder(token, id, { approve: false, note }), onSuccess: ok("Sent back to Procurement"), onError: toastError })
  const retry = useMutation({
    mutationFn: () => api.sendPurchaseOrder(token, id),
    onSuccess: (r) => { if (r.status === "FAILED") toast.error("It still did not go out. Check the vendor email and try again."); else ok("Emailed to the vendor")() },
    onError: toastError,
  })
  const resend = useMutation({ mutationFn: () => api.resendPurchaseOrder(token, id, note), onSuccess: () => { setResendOpen(false); ok("Sent again")() }, onError: toastError })
  const reopen = useMutation({ mutationFn: () => api.reopenQuotations(token, id, note), onSuccess: () => { setReopenOpen(false); ok("PO cancelled; quotations are open again")() }, onError: toastError })
  const pdf = useMutation({
    mutationFn: () => api.purchaseOrderPdf(token, id),
    onSuccess: (blob) => { const url = URL.createObjectURL(blob); window.open(url, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(url), 60_000) },
    onError: toastError,
  })

  if (q.isError) return <div className={CARD}><LoadError what="this purchase order" onRetry={() => void q.refetch()} /></div>
  if (!q.data) return <div className={CARD}><LoadingRows rows={5} /></div>
  const po = q.data.purchaseOrder
  const acting = po.can.edit || po.can.decide || po.can.retrySend

  return (
    <>
      <PageHeader
        title={po.poNo}
        subtitle={`${po.vendor.name} · ${formatBdt(po.total)} · ${PO_STATUS_LABELS[po.status]}`}
        actions={<>
          <Button variant="outline" nativeButton={false} render={<Link href={`/requisitions/${po.requisition.id}`} />}>{po.requisition.refNo}</Button>
          <Button variant="outline" disabled={pdf.isPending} onClick={() => pdf.mutate()}><RiDownload2Line aria-hidden />PDF</Button>
        </>}
      />

      {po.status === "APPROVED" && po.sendUnknown && (
        <section role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-warning-line bg-warning-tint p-4 text-sm">
          <RiErrorWarningLine className="size-5 text-warning" aria-hidden />
          <span className="flex-1 text-ink-body">Send status unknown: an email may already have reached {po.vendor.email}. Check with the vendor before sending again.</span>
        </section>
      )}
      {po.can.retrySend && (
        <section role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-danger-line bg-danger-tint p-4 text-sm">
          <RiErrorWarningLine className="size-5 text-danger" aria-hidden />
          <span className="flex-1 text-ink-body">Send failed. The vendor has not received this PO yet.</span>
          <Button disabled={retry.isPending} onClick={() => retry.mutate()}>Retry sending</Button>
        </section>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <section className={`${CARD} min-w-0`}><Preview po={po} /></section>
        <div className="order-first grid gap-4 xl:order-none">
          {po.can.edit && (
            <section className={`${CARD} grid gap-3 p-4`} aria-labelledby="prepare">
              <Heading level="card" id="prepare" className="flex items-center gap-2"><SunArc />Prepare this PO</Heading>
              {edit ? (
                <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
                  <label className="grid gap-1 text-sm">Delivery address<textarea rows={2} className={TEXTAREA} value={edit.deliveryAddress} onChange={(e) => setEdit({ ...edit, deliveryAddress: e.target.value })} /></label>
                  <label className="grid gap-1 text-sm">Terms<textarea rows={3} className={TEXTAREA} value={edit.terms} onChange={(e) => setEdit({ ...edit, terms: e.target.value })} /></label>
                  <div className="flex gap-2"><Button type="submit" disabled={save.isPending}>Save</Button><Button type="button" variant="outline" onClick={() => setEdit(null)}>Close</Button></div>
                </form>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setEdit({ deliveryAddress: po.deliveryAddress, terms: po.terms ?? "" })}>Edit address and terms</Button>
                  <Button disabled={submit.isPending} onClick={() => submit.mutate()}>Submit for approval</Button>
                  <Button variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" onClick={() => { setNote(""); setReopenOpen(true) }}>Reopen quotations</Button>
                </div>
              )}
              <p className="text-xs text-ink-muted">Items, prices and vendor come from the approved quotation. To change them, reopen quotations.</p>
            </section>
          )}
          {po.can.decide && (
            <section className={`${CARD} grid gap-3 p-4`} aria-labelledby="approve">
              <Heading level="card" id="approve" className="flex items-center gap-2"><SunArc />Your approval</Heading>
              <label className="grid gap-1 text-sm">Note (needed to send back)<textarea rows={2} className={TEXTAREA} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setConfirmSend(true)}>Approve and email vendor</Button>
                <Button variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" disabled={sendBack.isPending || note.trim().length < 3} onClick={() => sendBack.mutate()}>Send back</Button>
              </div>
            </section>
          )}
          {(po.dispatches.length > 0 || po.can.resend) && (
            <section className={`${CARD} grid gap-2 p-4 text-sm`} aria-labelledby="emails">
              <Heading level="card" id="emails">Emails to the vendor</Heading>
              {po.dispatches.length === 0 ? <p className="text-ink-muted">Not sent yet.</p> : (
                <ul className="space-y-2">
                  {po.dispatches.map((d, i) => (
                    <li key={i}>
                      <div className="font-medium text-ink">{d.kind === "SEND" ? "Sent" : "Resent"}: {d.status === "FAILED" ? <span className="text-danger">failed</span> : d.status === "LOGGED" ? "recorded only (email is switched off on this server)" : "delivered to the mail server"}</div>
                      <div className="text-xs text-ink-muted">{formatDateTime(d.sentAt)} · to {d.to}{d.cc.length ? ` · cc ${d.cc.join(", ")}` : ""}{d.sentByName ? ` · by ${d.sentByName}` : ""}</div>
                      {d.note && <div className="text-xs text-ink-soft">“{d.note}”</div>}
                    </li>
                  ))}
                </ul>
              )}
              {po.can.resend && <div><Button variant="outline" onClick={() => { setNote(""); setResendOpen(true) }}>Resend</Button></div>}
            </section>
          )}
          {!acting && po.status === "CANCELLED" && <p className="rounded-xl border border-line bg-surface p-4 text-sm text-ink-muted">This PO was cancelled.</p>}
        </div>
      </div>

      <ConfirmDialog
        open={confirmSend}
        onOpenChange={setConfirmSend}
        title={`Approve ${po.poNo} and email it?`}
        description={`It goes to ${po.vendor.email} with the PDF attached, copied to Procurement. A PO is sent once; sending again is a separate Resend.`}
        confirmLabel="Approve and email"
        danger={false}
        pending={approve.isPending}
        onConfirm={() => approve.mutate()}
      />
      <ConfirmDialog open={resendOpen} onOpenChange={setResendOpen} title={`Send ${po.poNo} again?`} description="The vendor gets the same PO a second time. Write why; it is kept with the PO." confirmLabel="Resend" danger={false} dismissLabel="Close" pending={resend.isPending || note.trim().length < 3} onConfirm={() => resend.mutate()}>
        <label className="grid gap-1 text-sm">Reason<input className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </ConfirmDialog>
      <ConfirmDialog open={reopenOpen} onOpenChange={setReopenOpen} title="Cancel this PO and reopen quotations?" description="The draft PO is cancelled (it stays in the history) and the requisition goes back to collecting quotations." confirmLabel="Reopen quotations" dismissLabel="Keep the PO" pending={reopen.isPending || note.trim().length < 3} onConfirm={() => reopen.mutate()}>
        <label className="grid gap-1 text-sm">Reason<input className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </ConfirmDialog>
    </>
  )
}
