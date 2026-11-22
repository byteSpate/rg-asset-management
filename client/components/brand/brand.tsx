import { cn } from "@/lib/utils"

/**
 * Rising Group Assets identity. A text wordmark until Rising sends their logo
 * (05-pilot-plan go-live checklist: letterhead/logo checked by Rising).
 */
export const BRAND_NAME = "Rising Group Assets"

export function BrandLogo({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 font-semibold tracking-tight", tone === "dark" ? "text-white" : "text-ink", className)}>
      <span className="text-[1.15em]">Rising Group</span>
      <span className="text-[0.85em] font-medium opacity-70">Assets</span>
    </span>
  )
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex size-8 items-center justify-center rounded-md bg-ink text-sm font-bold text-white", className)}>
      RG
    </span>
  )
}
