"use client"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

/** Placeholder rows while a list loads, so an empty message never shows before the data arrives. */
export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-6" />)}
    </div>
  )
}

/** A request failed: say so plainly and offer a retry, instead of loading forever. */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-ink-muted">
      <p>We could not load {what}. Check your connection and try again.</p>
      <Button variant="outline" onClick={onRetry}>Try again</Button>
    </div>
  )
}
