import type { Requisition } from "@/lib/api/types"
import { formatDate } from "@/lib/dates"
import { itemLabel } from "@/lib/requisitions"

/** The letter as it prints (D-08), on screen. The PDF is the same content on letterhead. */
export function LetterView({ r }: { r: Requisition }) {
  const item = itemLabel(r.category.name, r.quantity)
  return (
    <article className="space-y-4 p-5 text-sm leading-relaxed text-ink-body md:p-8" aria-label="Requisition letter">
      <div className="flex flex-wrap justify-between gap-2">
        <div>Ref: <span className="font-mono font-medium text-ink">{r.refNo ?? "Draft"}</span></div>
        <div>Date: {r.submittedAt ? formatDate(r.submittedAt) : "Not submitted"}</div>
      </div>
      <p>To: IT Manager<br />Rising Group</p>
      <p className="font-heading font-bold text-ink">Subject: Requisition for {item}</p>
      <dl className="grid gap-x-6 gap-y-2 rounded-lg border border-line p-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <dt className="text-ink-muted">Item</dt><dd>{item}</dd>
        <dt className="text-ink-muted">Specification</dt><dd className="whitespace-pre-line">{r.specification}</dd>
        <dt className="text-ink-muted">Purpose</dt><dd className="whitespace-pre-line">{r.purpose}</dd>
        <dt className="text-ink-muted">Urgency</dt><dd>{r.urgency === "URGENT" ? "Urgent" : "Normal"}</dd>
        <dt className="text-ink-muted">Needed by</dt><dd>{r.neededBy ? formatDate(r.neededBy) : "—"}</dd>
        {r.replacesAssetTag && (<><dt className="text-ink-muted">Replaces item</dt><dd className="font-mono">{r.replacesAssetTag}</dd></>)}
      </dl>
      <div>
        <div className="font-medium text-ink">{r.requester.fullName}</div>
        {r.requester.designation && <div>{r.requester.designation}</div>}
        <div>ID Code: <span className="font-mono">{r.requester.idCode}</span></div>
        <div>{r.department.name}</div>
      </div>
    </article>
  )
}
