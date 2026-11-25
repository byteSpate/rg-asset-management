"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"

import { PersonPicker, type Person } from "@/components/assets/person-picker"
import { ConfirmDialog } from "@/components/shell/confirm-dialog"
import { FIELD, TEXTAREA } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import type { Asset, Condition, CorrectableField } from "@/lib/api/types"
import { CONDITION_LABELS, CONDITIONS } from "@/lib/assets"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"
import { can } from "@/lib/permissions"

type Kind = "return" | "assign" | "correctHandover" | "check" | "usefulLife" | "retire" | "correct" | "requestRecheck" | "recheck"

const FIELD_LABELS: Record<CorrectableField, string> = { serialNumber: "Serial no.", brand: "Brand", model: "Model", location: "Location", warrantyMonths: "Warranty (months)" }

function ConditionSelect({ value, onChange, label }: { value: Condition; onChange: (c: Condition) => void; label: string }) {
  return (
    <label className="grid gap-1 text-sm">{label}
      <select className={FIELD} value={value} onChange={(e) => onChange(e.target.value as Condition)}>
        {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABELS[c]}</option>)}
      </select>
    </label>
  )
}

/** Every action on one item, shown by permission and state. Each opens one small dialog. */
export function AssetActions({ asset }: { asset: Asset }) {
  const token = useToken()
  const qc = useQueryClient()
  const { permissions } = useSession()
  const [open, setOpen] = useState<Kind | null>(null)
  const [condition, setCondition] = useState<Condition>("GOOD")
  const [note, setNote] = useState("")
  const [person, setPerson] = useState<Person | null>(null)
  const [months, setMonths] = useState(String(asset.usefulLifeMonths ?? 36))
  const [field, setField] = useState<CorrectableField>("serialNumber")
  const [value, setValue] = useState("")
  const [answers, setAnswers] = useState<Record<string, boolean>>({})
  const [result, setResult] = useState<"PASS" | "FAIL">("PASS")
  const cats = useQuery({ queryKey: ["categories", "all"], queryFn: () => api.categories(token, true), enabled: open === "recheck" })
  const checklist = cats.data?.categories.find((c) => c.id === asset.categoryId)?.qcChecklist ?? []

  const show = (k: Kind) => { setNote(""); setPerson(null); setCondition(k === "assign" ? "GOOD" : "GOOD"); setValue(""); setAnswers({}); setResult("PASS"); setOpen(k) }
  const act = useMutation({
    mutationFn: async (k: Kind): Promise<string> => {
      const n = note.trim() || null
      switch (k) {
        case "return": await api.returnAsset(token, asset.id, { conditionIn: condition, note: n }); return "Returned to the store"
        case "assign": await api.assignAsset(token, asset.id, { userId: person!.id, conditionOut: condition, note: n }); return `Handed to ${person!.fullName}`
        case "correctHandover": await api.correctHandover(token, asset.id, { userId: person!.id, reason: note }); return "Handover corrected"
        case "check": await api.clearCheck(token, asset.id, { condition, note: n }); return "Marked as checked"
        case "usefulLife": await api.setUsefulLife(token, asset.id, Number(months)); return "Useful life confirmed"
        case "retire": await api.retireAsset(token, asset.id, note); return "Retired"
        case "correct": await api.correctAsset(token, asset.id, { field, value: field === "warrantyMonths" ? (value.trim() ? Number(value) : null) : value, reason: note }); return "Corrected"
        case "requestRecheck": await api.requestRecheck(token, asset.id); return "Sent to QC for a re-check"
        case "recheck": await api.recheck(token, asset.id, { checklist: checklist.map((item) => ({ item, ok: !!answers[item] })), result, note: n }); return result === "PASS" ? "Re-check passed" : "Re-check failed: item retired"
      }
    },
    onSuccess: (msg) => {
      toast.success(msg)
      setOpen(null)
      for (const key of [["asset", asset.id], ["asset-history", asset.id], ["assets"], ["waiting"]]) void qc.invalidateQueries({ queryKey: key })
    },
    onError: toastError,
  })

  const p = permissions
  const officer = can(p, "assignment.manage")
  const active = asset.status !== "RETIRED"
  const buttons: [Kind, string][] = []
  if (officer && asset.holder) buttons.push(["return", "Take back"], ["correctHandover", "Correct handover"])
  if (officer && asset.status === "IN_STORE" && !asset.needsCheck && !asset.needsRecheck) buttons.push(["assign", "Give to someone"])
  if (officer && asset.needsCheck && active) buttons.push(["check", "Mark as checked"])
  if (can(p, "asset.useful_life") && active) buttons.push(["usefulLife", asset.usefulLifeConfirmed ? "Change useful life" : "Confirm useful life"])
  if (can(p, "asset.manage") && active) buttons.push(["correct", "Correct a detail"])
  if (can(p, "asset.manage") && active && !asset.holder && !asset.needsRecheck) buttons.push(["requestRecheck", "Send for QC re-check"])
  if (can(p, "qc.inspect") && asset.needsRecheck && active) buttons.push(["recheck", "Record QC re-check"])
  if (can(p, "asset.retire") && asset.status === "IN_STORE") buttons.push(["retire", "Retire"])
  if (buttons.length === 0) return null

  const noteBox = (label: string, required = false) => (
    <label className="grid gap-1 text-sm">{label}{required ? "" : " (optional)"}
      <textarea rows={2} className={TEXTAREA} value={note} onChange={(e) => setNote(e.target.value)} />
    </label>
  )
  const needsReason = note.trim().length >= 3
  const DIALOGS: Record<Kind, { title: string; description: string; confirm: string; ready: boolean; danger?: boolean; body: React.ReactNode }> = {
    return: { title: `Take back ${asset.assetTag}`, description: `From ${asset.holder?.fullName ?? ""}. It goes back to the store.`, confirm: "Take back", ready: true, body: <>{<ConditionSelect label="Condition now" value={condition} onChange={setCondition} />}{noteBox("Note")}</> },
    assign: { title: `Give ${asset.assetTag} to someone`, description: "They'll be asked to confirm they received it.", confirm: "Hand over", ready: !!person, body: <><PersonPicker value={person} onChange={setPerson} /><ConditionSelect label="Condition" value={condition} onChange={setCondition} />{noteBox("Note")}</> },
    correctHandover: { title: "Correct the handover", description: `Use this when ${asset.holder?.fullName ?? "the wrong person"} never had it. Both records stay in the history, marked as a correction.`, confirm: "Correct", ready: !!person && needsReason, body: <><PersonPicker value={person} onChange={setPerson} label="Who really has it" />{noteBox("What went wrong", true)}</> },
    check: { title: `Check ${asset.assetTag}`, description: "Record what you found when you looked at it.", confirm: "Mark as checked", ready: true, body: <><ConditionSelect label="Condition" value={condition} onChange={setCondition} />{noteBox("Note")}</> },
    usefulLife: { title: "Useful life", description: "How long Rising expects to use this item, counted from the purchase date.", confirm: "Confirm", ready: Number(months) >= 1 && Number(months) <= 240, body: <label className="grid gap-1 text-sm">Months<input inputMode="numeric" className={FIELD} value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, ""))} /></label> },
    retire: { title: `Retire ${asset.assetTag}?`, description: "This can't be undone. The item and its history stay in the register.", confirm: "Retire", danger: true, ready: needsReason, body: noteBox("Why", true) },
    correct: {
      title: "Correct a detail", description: "For typing mistakes. The old value stays in the history with your reason.", confirm: "Save correction", ready: needsReason && (field !== "warrantyMonths" || /^\d{0,3}$/.test(value.trim())),
      body: <>
        <label className="grid gap-1 text-sm">Detail
          <select className={FIELD} value={field} onChange={(e) => setField(e.target.value as CorrectableField)}>{(Object.keys(FIELD_LABELS) as CorrectableField[]).map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Correct value<input className={FIELD} inputMode={field === "warrantyMonths" ? "numeric" : undefined} value={value} onChange={(e) => setValue(e.target.value)} /></label>
        {noteBox("Reason", true)}
      </>,
    },
    requestRecheck: { title: "Send for a QC re-check?", description: "QC checks it again. If it fails, it is retired with the reason.", confirm: "Send to QC", ready: true, danger: false, body: null },
    recheck: {
      title: `QC re-check of ${asset.assetTag}`, description: "Tick what is OK. A fail retires the item.", confirm: result === "PASS" ? "Pass" : "Fail and retire", danger: result === "FAIL",
      ready: checklist.length > 0 && (result === "PASS" ? checklist.every((i) => answers[i]) : needsReason),
      body: <>
        <fieldset className="grid gap-2">
          {checklist.map((item) => (
            <label key={item} className="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3 text-sm">
              <input type="checkbox" className="size-5" checked={!!answers[item]} onChange={(e) => setAnswers((a) => ({ ...a, [item]: e.target.checked }))} />{item}
            </label>
          ))}
        </fieldset>
        <label className="grid gap-1 text-sm">Result
          <select className={FIELD} value={result} onChange={(e) => setResult(e.target.value as "PASS" | "FAIL")}><option value="PASS">Pass</option><option value="FAIL">Fail</option></select>
        </label>
        {noteBox(result === "FAIL" ? "What is wrong" : "Note", result === "FAIL")}
      </>,
    },
  }
  const d = open ? DIALOGS[open] : null
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {buttons.map(([k, label]) => <Button key={k} variant={k === "retire" ? "outline" : "outline"} className={k === "retire" ? "text-danger hover:bg-danger-tint hover:text-danger" : undefined} onClick={() => show(k)}>{label}</Button>)}
      {d && (
        <ConfirmDialog open onOpenChange={(o) => !o && setOpen(null)} title={d.title} description={d.description} confirmLabel={d.confirm} danger={d.danger ?? false} pending={act.isPending || !d.ready} onConfirm={() => d.ready && act.mutate(open!)}>
          {d.body && <div className="grid gap-3">{d.body}</div>}
        </ConfirmDialog>
      )}
    </div>
  )
}
