"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { Heading } from "@/components/ds/heading"
import { CARD, FIELD, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { ROLE_LABELS } from "@/lib/api/types"
import { useToken } from "@/lib/auth/use-token"
import { PERMISSION_LABELS } from "@/lib/permissions"

type Kind = "days" | "int" | "roles" | "text"
const FIELDS: { key: string; label: string; help: string; kind: Kind }[] = [
  { key: "warranty.reminderDays", label: "Warranty reminder days", help: "Days before expiry, comma-separated (e.g. 30, 7).", kind: "days" },
  { key: "warranty.recipientRoles", label: "Warranty reminder goes to", help: "Roles, comma-separated (e.g. IT_MANAGER, IT_OFFICER).", kind: "roles" },
  { key: "tracking.stuckDays", label: "Stuck after (days)", help: "A requisition with one person longer than this is flagged.", kind: "int" },
  { key: "format.assetTagPrefix", label: "Asset Tag prefix", help: "Tags look like RG-AST-00001.", kind: "text" },
  { key: "format.userCodePrefix", label: "Generated ID Code prefix", help: "Used only when an ID Code is left blank.", kind: "text" },
]

function toText(v: unknown) { return Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v) }
function parse(kind: Kind, s: string): unknown {
  if (kind === "days") return s.split(",").map((x) => Number(x.trim())).filter((n) => !Number.isNaN(n))
  if (kind === "roles") return s.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean)
  if (kind === "int") return Number(s)
  return s.trim().toUpperCase()
}

function SettingRow({ field, value }: { field: (typeof FIELDS)[number]; value: unknown }) {
  const token = useToken()
  const qc = useQueryClient()
  const [text, setText] = useState(toText(value))
  const save = useMutation({
    mutationFn: () => api.saveSetting(token, field.key, parse(field.kind, text)),
    onSuccess: () => { toast.success(`${field.label} saved`); void qc.invalidateQueries({ queryKey: ["settings"] }) },
    onError: toastError,
  })
  return (
    <form className="grid gap-2 px-4 py-3 sm:grid-cols-[14rem_1fr_auto] sm:items-center" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <div><div className="text-sm font-medium">{field.label}</div><div className="text-xs text-ink-muted">{field.help}</div></div>
      <input aria-label={field.label} className={FIELD} value={text} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" variant="outline" disabled={save.isPending}>Save</Button>
    </form>
  )
}

export default function SettingsPage() {
  const token = useToken()
  const { data } = useQuery({ queryKey: ["settings"], queryFn: () => api.settings(token) })
  const { data: health } = useQuery({ queryKey: ["settings-health"], queryFn: () => api.settingsHealth(token) })
  const problems = [
    ...(health?.missingHolders ?? []).map((k) => `No one can: ${PERMISSION_LABELS[k]}`),
    ...(health?.departmentsWithoutReviewer ?? []).map((d) => `No one can check requisitions from ${d.name}`),
  ]
  return (
    <>
      <PageHeader title="Settings" subtitle={`Defaults agreed for the pilot. Role names: ${Object.keys(ROLE_LABELS).join(", ")}.`} />
      <section className={`${CARD} mb-6 p-4`}>
        <Heading level="card" className="mb-2">Setup check</Heading>
        {problems.length === 0 ? <p className="text-sm text-ink-muted">Every step has someone who can do it.</p> : <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      </section>
      <section className={`${CARD} divide-y divide-line`}>
        {data && FIELDS.map((f) => <SettingRow key={f.key} field={f} value={data.settings[f.key]} />)}
      </section>
    </>
  )
}
