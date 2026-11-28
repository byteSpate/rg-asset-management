import type { ReactNode } from "react"

import { BrandLogo } from "@/components/brand/brand"
import { Heading } from "@/components/ds/heading"

/**
 * The split screen every signed-out page sits in.
 *
 * This was inline in the login page until password reset needed it too. The
 * reasoning that put the brand panel there applies harder on the reset
 * screens: a sign-in is something you went looking for, while a reset link is
 * opened from an email, cold, often on a phone, and the panel is the only
 * thing on the page that says which system is being changed.
 *
 * Only the right-hand column varies. The panel's own copy is about Rising Group Assets
 * rather than about the form beside it, so it stays fixed here instead of
 * becoming three near-identical props.
 */
export function AuthShell({
  title,
  subtitle,
  footer,
  children,
}: {
  title: string
  subtitle: string
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-h-[100dvh] w-full flex-col md:flex-row">
      {/*
        Below md this collapses to a strip carrying the brand alone. The panel
        is not decoration: on a shared office machine it is the only thing that
        says which system is being signed into.
      */}
      <aside className="relative isolate flex w-full min-w-0 flex-col overflow-hidden bg-brand-deep px-6 py-5 text-white md:sticky md:top-0 md:h-[100dvh] md:w-[42%] md:min-w-95 md:self-start md:p-10">
        {/*
          Rising's sun, rising from the foot of the band: the logo's own arc
          at panel scale, crisp and flat like the mark. It is the brand, not
          decoration standing in for content.
        */}
        <svg
          aria-hidden
          viewBox="0 0 200 100"
          className="pointer-events-none absolute -bottom-px left-1/2 -z-10 hidden w-[min(130%,90dvh)] -translate-x-1/2 text-sun md:block"
        >
          <path d="M8 100a92 92 0 0 1 184 0h-30a62 62 0 0 0-124 0Z" fill="currentColor" />
        </svg>
        <BrandLogo onBrand className="h-14 self-start md:h-16" />

        {/*
          The panel is one screen tall and stays put while a long form scrolls,
          and the copy sits under the logo rather than mid-panel, so the sun
          (capped by screen height) never rises into it.
        */}
        <div className="mt-[9dvh] hidden max-w-105 md:block">
          <Heading level="hero" className="text-stat leading-[1.12]">
            Every item, from request to handover.
          </Heading>
          <p className="mt-4.5 max-w-[46ch] text-body leading-[1.7] text-white/80">
            Write a requisition, approve it, buy it, check it, hand it over. Rising Group&apos;s
            assets, one place.
          </p>
        </div>

        {/* No tagline line here: the lockup above already carries it, and
            printing it twice on one panel reads as a mistake. */}
      </aside>

      <main className="flex flex-1 items-start justify-center px-5 pt-10 pb-12 md:items-center md:px-7 md:py-10">
        <div className="w-full max-w-100">
          <Heading level="display">{title}</Heading>
          <p className="mt-2 mb-7 text-body-sm text-ink-muted">{subtitle}</p>

          {children}

          {footer ? (
            <div className="mt-6 border-t border-line pt-5 text-center text-caption leading-[1.6] text-ink-muted">
              {footer}
            </div>
          ) : null}
        </div>
      </main>
    </div>
  )
}
