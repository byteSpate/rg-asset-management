import { Img } from "@/components/ds/img"
import { cn } from "@/lib/utils"

/**
 * Rising Group Assets identity: Rising's own logo (supplied 2026-11-24), plus
 * the word "Assets" so people know which Rising system they are in.
 * `onBrand` is the white knockout for the deep-green band; the sun stays yellow.
 */
export const BRAND_NAME = "Rising Group Assets"

export function BrandLogo({ className, onBrand = false, showProduct = true }: { className?: string; onBrand?: boolean; showProduct?: boolean }) {
  return (
    <span className={cn("inline-flex items-end gap-2.5", className)}>
      <Img
        src={onBrand ? "/brand/rising-logo-white.png" : "/brand/rising-logo.png"}
        alt="Rising Group"
        width={994}
        height={557}
        loading="eager"
        className="h-full w-auto"
      />
      {showProduct && (
        <span className={cn("pb-[0.15em] font-heading text-caption font-bold tracking-[0.18em] uppercase", onBrand ? "text-sun" : "text-brand-strong")}>
          Assets
        </span>
      )}
    </span>
  )
}

/**
 * The sun arc from Rising's logo, as a crisp mark. In the app it means one
 * thing: something is waiting for you.
 */
export function SunArc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 12" aria-hidden className={cn("h-3 w-6 text-sun", className)}>
      <path d="M2 12a10 10 0 0 1 20 0h-4.5a5.5 5.5 0 0 0-11 0Z" fill="currentColor" />
    </svg>
  )
}
