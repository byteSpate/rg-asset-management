"use client"

import { RiErrorWarningLine } from "@remixicon/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"

import { Heading } from "@/components/ds/heading"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { setupItems, toggleInList } from "@/lib/admin"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { ROLE_LABELS, ROLES, type Role } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"

type Kind = "days" | "int" | "roles" | "text"
const FIELDS: { key: string; label: string; help: string; kind: Kind }[] = [
  { key: "warranty.reminderDays", label: "Warranty reminder days", help: "Days before expiry, comma-separated (e.g. 30, 7).", kind: "days" },
  { key: "warranty.recipientRoles", label: "Warranty reminder goes to", help: "Everyone with these roles gets the reminder.", kind: "roles" },
  { key: "tracking.stuckDays", label: "Stuck after (days)", help: "A requisition with one person longer than this is flagged.", kind: "int" },
  { key: "format.assetTagPrefix", label: "Asset Tag prefix", help: "Tags look like RG-AST-00001.", kind: "text" },
  { key: "format.userCodePrefix", label: "Generated ID Code prefix", help: "Used only when an ID Code is left blank.", kind: "text" },
]

function toText(v: unknown) { return Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v) }
function parse(kind: Kind, s: string): unknown {
  if (kind === "days") return s.split(",").map((x) => Number(x.trim())).filter((n) => !Number.isNaN(n))
  if (kind === "int") return Number(s)
  return s.trim().toUpperCase()
}

function SettingRow({ field, value }: { field: (typeof FIELDS)[number]; value: unknown }) {
  const token = useToken()
  const qc = useQueryClient()
  const [text, setText] = useState(toText(value))
  const [roles, setRoles] = useState<Role[]>(Array.isArray(value) ? (value as Role[]) : [])
  const save = useMutation({
    mutationFn: () => api.saveSetting(token, field.key, field.kind === "roles" ? roles : parse(field.kind, text)),
    onSuccess: () => { toast.success(`${field.label} saved`); void qc.invalidateQueries({ queryKey: ["settings"] }) },
    onError: toastError,
  })
  return (
    <form className="grid gap-2 px-4 py-3 sm:grid-cols-[14rem_1fr_auto] sm:items-start" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <div><div className="text-sm font-medium" id={`${field.key}-label`}>{field.label}</div><div className="text-xs text-ink-muted">{field.help}</div></div>
      {field.kind === "roles" ? (
        // Checkboxes, not typed role codes: a typo there sent reminders to nobody (audit P1).
        <fieldset aria-labelledby={`${field.key}-label`} className="grid gap-x-4 sm:grid-cols-2">
          {ROLES.map((r) => (
            <label key={r} className="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
              <input type="checkbox" className="size-4 accent-ink" checked={roles.includes(r)} onChange={() => setRoles((cur) => toggleInList(cur, r))} />
              {ROLE_LABELS[r]}
            </label>
          ))}
        </fieldset>
      ) : (
        <input aria-labelledby={`${field.key}-label`} className={FIELD} value={text} onChange={(e) => setText(e.target.value)} />
      )}
      <Button type="submit" variant="outline" disabled={save.isPending}>Save</Button>
    </form>
  )
}

export default function SettingsPage() {
  const token = useToken()
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.settings(token) })
  // Same source and wording as "Waiting for me" on Home (audit P2).
  const waiting = useQuery({ queryKey: ["waiting"], queryFn: () => api.waiting(token) })
  const problems = setupItems(waiting.data?.items ?? [])
  return (
    <>
      <PageHeader title="Settings" subtitle="Defaults agreed for the pilot. Each one saves on its own." />
      {problems.length > 0 && (
        <section className="mb-6 rounded-xl border border-warning-line bg-warning-tint p-4" aria-labelledby="setup-check">
          <Heading level="card" id="setup-check" className="flex items-center gap-2">
            <RiErrorWarningLine className="size-4.5 text-warning" aria-hidden />
            {problems.length === 1 ? "1 step has no one to do it" : `${problems.length} steps have no one to do them`}
          </Heading>
          <ul className="mt-2 space-y-1 text-sm text-ink-body">{problems.map((p) => <li key={p.refNo}>{p.title}</li>)}</ul>
          <Link href="/admin/users" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-4 md:min-h-0">Give these to people on the Users page</Link>
        </section>
      )}
      <section className={`${CARD} divide-y divide-line`}>
        {settings.isPending ? <LoadingRows rows={5} /> : settings.isError ? <LoadError what="the settings" onRetry={() => void settings.refetch()} /> : FIELDS.map((f) => <SettingRow key={f.key} field={f} value={settings.data.settings[f.key]} />)}
      </section>
    </>
  )
}
