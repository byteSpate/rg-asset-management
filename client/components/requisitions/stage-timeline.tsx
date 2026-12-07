import type { StageEntry } from "@/lib/api/types"
import { daysSince, formatDateTime } from "@/lib/dates"
import { EXIT_LABELS, STAGE_LABELS } from "@/lib/requisitions"
import { cn } from "@/lib/utils"

/** Who held it and for how long (SRS §4), newest at the bottom. */
export function StageTimeline({ stages }: { stages: StageEntry[] }) {
  return (
    <ol className="divide-y divide-line">
      {stages.map((s, i) => {
        const open = !s.leftAt
        const days = open ? daysSince(s.enteredAt) : null
        return (
          <li key={i} className={cn("grid gap-1 px-4 py-3 text-sm sm:grid-cols-[12rem_1fr_auto]", open && "bg-sun-tint/60")}>
            <div className="font-medium text-ink">{STAGE_LABELS[s.stage]}</div>
            <div className="text-ink-body">
              {s.holderLabel}
              <span className="text-ink-muted"> · from {formatDateTime(s.enteredAt)}</span>
              {s.exitAction && (
                <span className="text-ink-muted"> · {EXIT_LABELS[s.exitAction] ?? s.exitAction}{s.actorName ? ` by ${s.actorName}` : ""}{s.leftAt ? ` on ${formatDateTime(s.leftAt)}` : ""}</span>
              )}
              {s.note && <p className="mt-1 text-ink-soft">“{s.note}”</p>}
            </div>
            <div className="text-right tabular-nums text-ink-muted">{open ? `${days} day${days === 1 ? "" : "s"} so far` : ""}</div>
          </li>
        )
      })}
    </ol>
  )
}
