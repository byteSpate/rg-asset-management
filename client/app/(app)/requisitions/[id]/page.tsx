"use client"

import { RiDownload2Line } from "@remixicon/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { use, useState } from "react"
import { toast } from "sonner"

import { Heading } from "@/components/ds/heading"
import { HandoverPanel } from "@/components/assets/handover-panel"
import { NextStepCard } from "@/components/guide/next-step"
import { CancelAction, DecisionPanel } from "@/components/requisitions/decision-panel"
import { LetterView } from "@/components/requisitions/letter-view"
import { QuotationsPanel } from "@/components/requisitions/quotations-panel"
import { fieldErrorFrom, RequisitionForm } from "@/components/requisitions/requisition-form"
import { StageTimeline } from "@/components/requisitions/stage-timeline"
import { CARD, PageHeader } from "@/components/shell/page"
import { LoadError, LoadingRows } from "@/components/shell/states"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api/app"
import { toastError } from "@/lib/api/errors"
import { isFullRequisition, type DraftBody, type RequesterRequisition } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { useToken } from "@/lib/auth/use-token"
import { can } from "@/lib/permissions"
import { formatDateTime } from "@/lib/dates"
import { REQUESTER_NEXT } from "@/lib/guide"
import { itemLabel, PUBLIC_STATUS_LABELS, STAGE_LABELS, statusTone } from "@/lib/requisitions"
import { cn } from "@/lib/utils"

function RequesterStatus({ r }: { r: RequesterRequisition }) {
  const tone = statusTone(r.publicStatus)
  return (
    <section className={cn("rounded-xl border p-4", tone === "danger" && "border-danger-line bg-danger-tint", tone === "success" && "border-success-line bg-success-tint", tone === "neutral" && "border-line bg-surface")}>
      <Heading level="card">{PUBLIC_STATUS_LABELS[r.publicStatus]}</Heading>
      {r.rejectionReason && <p className="mt-1 text-sm text-ink-body">Reason: {r.rejectionReason}</p>}
      <p className="mt-2 text-sm text-ink-body"><span className="font-medium text-ink-soft">What happens next: </span>{REQUESTER_NEXT[r.publicStatus]}</p>
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
        <dt className="text-ink-muted">Item</dt><dd>{itemLabel(r.category.name, r.quantity)}</dd>
        <dt className="text-ink-muted">Specification</dt><dd className="whitespace-pre-line">{r.specification}</dd>
        <dt className="text-ink-muted">Submitted</dt><dd>{r.submittedAt ? formatDateTime(r.submittedAt) : "—"}</dd>
      </dl>
    </section>
  )
}

export default function RequisitionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const token = useToken()
  const qc = useQueryClient()
  const { permissions } = useSession()
  const q = useQuery({ queryKey: ["requisition", id], queryFn: () => api.requisition(token, id) })
  const [errors, setErrors] = useState({})
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["requisition", id] })
    void qc.invalidateQueries({ queryKey: ["requisitions"] })
  }
  const saveDraft = useMutation({
    mutationFn: async ({ body, send }: { body: DraftBody; send: boolean }) => {
      await api.updateRequisition(token, id, body)
      if (send) await api.submitRequisition(token, id)
      return send
    },
    onSuccess: (sent) => { toast.success(sent ? "Sent for department check" : "Draft saved"); setErrors({}); refresh() },
    onError: (err) => { const fe = fieldErrorFrom(err); if (fe) setErrors(fe); else toastError(err) },
  })
  const download = useMutation({
    mutationFn: () => api.letterPdf(token, id),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob)
      window.open(url, "_blank", "noopener")
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    },
    onError: toastError,
  })

  if (q.isError) return <div className={CARD}><LoadError what="this requisition" onRetry={() => void q.refetch()} /></div>
  if (!q.data) return <div className={CARD}><LoadingRows rows={5} /></div>
  const r = q.data.requisition

  if (!isFullRequisition(r)) {
    return (
      <>
        <PageHeader
          title={r.refNo ?? "Requisition"}
          subtitle={itemLabel(r.category.name, r.quantity)}
          actions={<>
            <Button variant="outline" nativeButton={false} render={<Link href="/requisitions" />}>Back</Button>
            {r.refNo && <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate()}><RiDownload2Line aria-hidden />Letter PDF</Button>}
          </>}
        />
        <RequesterStatus r={r} />
      </>
    )
  }

  const draft = r.stage === "DRAFT"
  const hasSide = r.can.deptDecide || r.can.itDecide || r.reservedAssets.length > 0
  return (
    <>
      <PageHeader
        title={r.refNo ?? "Draft requisition"}
        subtitle={`${itemLabel(r.category.name, r.quantity)} · ${r.requester.fullName} · ${r.department.name} · ${STAGE_LABELS[r.stage]}`}
        actions={<>
          <Button variant="outline" nativeButton={false} render={<Link href="/requisitions" />}>Back</Button>
          {!draft && <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate()}><RiDownload2Line aria-hidden />Letter PDF</Button>}
          <CancelAction r={r} onDone={refresh} />
        </>}
      />
      <NextStepCard r={r} />
      {r.rejectionReason && (
        <p role="status" className="mb-4 rounded-xl border border-danger-line bg-danger-tint p-4 text-sm text-ink-body">Rejected: {r.rejectionReason}</p>
      )}
      {r.can.edit ? (
        <RequisitionForm
          initial={{ categoryId: r.category.id, quantity: r.quantity, specification: r.specification, purpose: r.purpose, urgency: r.urgency, neededBy: r.neededBy, replacesAssetTag: r.replacesAssetTag }}
          busy={saveDraft.isPending}
          errors={errors}
          onSaveDraft={(body) => saveDraft.mutate({ body, send: false })}
          onSubmit={(body) => saveDraft.mutate({ body, send: true })}
        />
      ) : (
        <div className={cn("grid gap-4", hasSide && "xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start")}>
          <div className="grid min-w-0 gap-4">
            {r.fulfilment === "PURCHASE" && (r.can.manageQuotes || r.can.approveQuote || can(permissions, "price.view")) && <QuotationsPanel r={r} />}
            <section className={CARD}><LetterView r={r} /></section>
            <section className={CARD} aria-labelledby="trail">
              <Heading level="card" id="trail" className="border-b border-line px-4 py-3">Who has had it</Heading>
              <StageTimeline stages={r.stages} />
            </section>
          </div>
          {hasSide && <div className="order-first grid gap-4 xl:order-none">
            <DecisionPanel r={r} />
            {r.reservedAssets.length > 0 && (
              <HandoverPanel requisitionId={r.id} requester={r.requester.fullName} items={r.reservedAssets} canHandOver={r.stage === "AWAITING_HANDOVER" && can(permissions, "assignment.manage")} />
            )}
          </div>}
        </div>
      )}
    </>
  )
}
