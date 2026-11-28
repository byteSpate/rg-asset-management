"use client"

import { RiDownload2Line } from "@remixicon/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/shell/confirm-dialog"
import { CARD, FIELD, PageHeader, TEXTAREA } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { Vendor } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"
import { saveBlob } from "@/lib/files"
import { can } from "@/lib/permissions"
import { useDebounced } from "@/lib/use-debounced"

const EMPTY = { name: "", email: "", contactPerson: "", phone: "", address: "", tradeLicenseNo: "", binVat: "", notes: "" }
type Form = typeof EMPTY

/** The approved vendor list (SRS §6.3): quotations and POs can only use these. */
export default function VendorsPage() {
  const token = useToken()
  const qc = useQueryClient()
  const { permissions } = useSession()
  const manage = can(permissions, "vendor.manage")
  const [search, setSearch] = useState("")
  const q = useDebounced(search.trim(), 250)
  const list = useQuery({ queryKey: ["vendors", q], queryFn: () => api.vendors(token, { all: true, q }), placeholderData: (prev) => prev })
  const [editing, setEditing] = useState<Vendor | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState<Vendor | null>(null)
  const refresh = () => void qc.invalidateQueries({ queryKey: ["vendors"] })

  const startAdd = () => { setEditing(null); setForm(EMPTY); setOpen(true) }
  const startEdit = (v: Vendor) => {
    setEditing(v)
    setForm({ name: v.name, email: v.email, contactPerson: v.contactPerson ?? "", phone: v.phone ?? "", address: v.address ?? "", tradeLicenseNo: v.tradeLicenseNo ?? "", binVat: v.binVat ?? "", notes: v.notes ?? "" })
    setOpen(true)
  }
  const save = useMutation({
    mutationFn: () => (editing ? api.updateVendor(token, editing.id, form) : api.createVendor(token, form)),
    onSuccess: ({ vendor }) => { toast.success(editing ? "Vendor updated" : `${vendor.code} added`); setOpen(false); refresh() },
    onError: toastError,
  })
  const toggle = useMutation({
    mutationFn: (v: Vendor) => api.updateVendor(token, v.id, { isActive: !v.isActive }),
    onSuccess: () => { setConfirming(null); refresh() },
    onError: (err) => { setConfirming(null); toastError(err) },
  })
  const download = useMutation({
    mutationFn: () => api.vendorsFile(token),
    onSuccess: (blob) => saveBlob(blob, `vendors-${new Date().toISOString().slice(0, 10)}.xlsx`),
    onError: toastError,
  })
  const field = (k: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="grid gap-1 text-sm">{label}<input className={FIELD} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} /></label>
  )

  return (
    <>
      <PageHeader title="Vendors" subtitle="Only vendors on this list can be quoted or sent a purchase order." actions={<>
        <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate()}><RiDownload2Line aria-hidden />{download.isPending ? "Preparing…" : "Download Excel"}</Button>
        {manage && <Button onClick={startAdd}>Add vendor</Button>}
      </>} />
      {open && (
        <form className={`${CARD} mb-4 grid gap-3 p-4 md:grid-cols-2`} onSubmit={(e) => { e.preventDefault(); save.mutate() }} aria-label={editing ? `Edit ${editing.name}` : "Add vendor"}>
          {field("name", "Name", { required: true })}
          {field("email", "Email (POs are sent here)", { required: true, type: "email" })}
          {field("contactPerson", "Contact person")}
          {field("phone", "Phone", { inputMode: "tel" })}
          <label className="grid gap-1 text-sm md:col-span-2">Address<textarea rows={2} className={TEXTAREA} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
          {field("tradeLicenseNo", "Trade licence no.")}
          {field("binVat", "BIN / VAT no.")}
          <label className="grid gap-1 text-sm md:col-span-2">Notes<textarea rows={2} className={TEXTAREA} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit" disabled={save.isPending}>{editing ? "Save changes" : "Add vendor"}</Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button>
          </div>
        </form>
      )}
      <input type="search" aria-label="Search vendors" placeholder="Search" className={`${FIELD} mb-4 sm:w-64`} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className={CARD}>
        {list.isPending ? <LoadingRows /> : list.isError ? <LoadError what="the vendors" onRetry={() => void list.refetch()} /> : list.data.vendors.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">{q ? "No vendors match." : "No vendors yet. Add the ones Rising buys from."}</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.data.vendors.map((v) => (
              <li key={v.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="basis-full font-mono text-xs font-medium text-ink-muted sm:basis-auto sm:w-20 sm:text-sm sm:text-ink">{v.code}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-ink">{v.name}{!v.isActive && <span className="ml-2 text-xs font-normal text-ink-muted">(inactive)</span>}</div>
                  <div className="text-xs text-ink-muted">{[v.contactPerson, v.email, v.phone].filter(Boolean).join(" · ")}</div>
                </div>
                {manage && (
                  <div className="flex">
                    <Button size="sm" variant="ghost" onClick={() => startEdit(v)}>Edit</Button>
                    {v.isActive
                      ? <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-tint hover:text-danger" onClick={() => setConfirming(v)}>Deactivate</Button>
                      : <Button size="sm" variant="ghost" onClick={() => toggle.mutate(v)}>Reactivate</Button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog
        open={!!confirming}
        onOpenChange={(o) => !o && setConfirming(null)}
        title={`Deactivate ${confirming?.name ?? ""}?`}
        description="They can't be quoted or sent new purchase orders. Their past quotations and POs stay. You can reactivate them later."
        confirmLabel="Deactivate"
        pending={toggle.isPending}
        onConfirm={() => confirming && toggle.mutate(confirming)}
      />
    </>
  )
}
