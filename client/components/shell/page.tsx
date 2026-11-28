import { Heading } from "@/components/ds/heading"

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <Heading level="page">{title}</Heading>
        {subtitle && <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>}
    </div>
  )
}

export const FIELD = "h-11 w-full md:h-9 rounded-lg border border-line bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
export const CARD = "rounded-xl border border-line bg-surface"
/** Multi-line field: FIELD's look without its fixed height. */
export const TEXTAREA = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
