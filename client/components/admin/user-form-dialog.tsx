"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { FIELD } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api } from "@/lib/api/app"
import { ApiError } from "@/lib/api/client"
import { ROLE_LABELS, ROLES, type Role, type UserAccount } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"

interface Props {
  open: boolean
  onOpenChange: (v: boolean) => void
  user?: UserAccount | null
}

/** Create (sends an invite with a temporary password) or edit a user. */
export function UserFormDialog({ open, onOpenChange, user }: Props) {
  const token = useToken()
  const qc = useQueryClient()
  const { data: deps } = useQuery({ queryKey: ["departments"], queryFn: () => api.departments(token), enabled: open })
  const [form, setForm] = useState(() => ({
    fullName: user?.fullName ?? "", email: user?.email ?? "", idCode: user?.idCode ?? "", role: (user?.role ?? "EMPLOYEE") as Role,
    departmentId: user?.departmentId ?? "", phone: user?.phone ?? "", designation: user?.designation ?? "",
  }))
  const [fieldError, setFieldError] = useState<{ field?: string; message: string } | null>(null)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, idCode: form.idCode || null, phone: form.phone || null, designation: form.designation || null }
      return user ? api.updateUser(token, user.id, { ...body, idCode: form.idCode || undefined }) : api.createUser(token, body)
    },
    onSuccess: () => {
      toast.success(user ? "Saved" : `Invite sent to ${form.email}`)
      void qc.invalidateQueries({ queryKey: ["users"] })
      void qc.invalidateQueries({ queryKey: ["user"] })
      onOpenChange(false)
    },
    onError: (err) => {
      const field = err instanceof ApiError ? (err.details?.field as string | undefined) : undefined
      setFieldError({ field, message: err instanceof ApiError ? err.message : "Couldn't save" })
    },
  })

  const err = (f: string) => (fieldError?.field === f ? <p className="mt-1 text-xs text-destructive">{fieldError.message}</p> : null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{user ? "Edit user" : "New user"}</DialogTitle></DialogHeader>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); setFieldError(null); save.mutate() }}>
          <label className="text-sm sm:col-span-2">Full name<input required className={FIELD} value={form.fullName} onChange={set("fullName")} /></label>
          <label className="text-sm">Work email<input required type="email" className={FIELD} value={form.email} onChange={set("email")} />{err("email")}</label>
          <label className="text-sm">ID Code<input className={FIELD} placeholder="Leave blank to generate" value={form.idCode} onChange={set("idCode")} />{err("idCode")}</label>
          <label className="text-sm">Role
            <select className={FIELD} value={form.role} onChange={set("role")}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
          </label>
          <label className="text-sm">Department
            <select required className={FIELD} value={form.departmentId} onChange={set("departmentId")}>
              <option value="" disabled>Choose…</option>
              {deps?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>{err("departmentId")}
          </label>
          <label className="text-sm">Phone<input className={FIELD} value={form.phone} onChange={set("phone")} /></label>
          <label className="text-sm">Designation<input className={FIELD} value={form.designation} onChange={set("designation")} /></label>
          {fieldError && !fieldError.field && <p className="text-sm text-destructive sm:col-span-2">{fieldError.message}</p>}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{user ? "Save" : "Create and invite"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
