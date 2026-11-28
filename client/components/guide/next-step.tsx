"use client"

import { RiArrowRightLine, RiCheckLine, RiUserSharedLine } from "@remixicon/react"
import Link from "next/link"

import { Heading } from "@/components/ds/heading"
import { Button } from "@/components/ui/button"
import type { Requisition } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { useSignOut } from "@/lib/auth/use-sign-out"
import { rememberDemoEmail } from "@/lib/demo-switch"
import { DEMO_MODE, demoAccountFor, nextStep, pathSteps, type PathStep } from "@/lib/guide"
import { cn } from "@/lib/utils"

/** The route a requisition takes, with where this one is now. */
export function PathStrip({ steps }: { steps: PathStep[] }) {
  return (
    <ol aria-label="The steps of a requisition" className="flex flex-wrap items-center gap-x-1 gap-y-2 text-xs">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-1" aria-current={s.state === "current" ? "step" : undefined}>
          {i > 0 && <span aria-hidden className={cn("h-px w-3", s.state === "skipped" ? "bg-line" : "bg-line-strong")} />}
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 whitespace-nowrap",
              s.state === "done" && "border-brand/30 bg-brand-tint text-brand-strong",
              s.state === "current" && "border-sun bg-sun font-semibold text-ink",
              s.state === "todo" && "border-line-strong bg-surface text-ink-soft",
              s.state === "skipped" && "border-dashed border-line bg-transparent text-ink-muted line-through decoration-ink-muted/60",
            )}
            title={s.state === "skipped" ? "Not needed for this one" : undefined}
          >
            {s.state === "done" && <RiCheckLine aria-hidden className="size-3" />}
            {s.label}
            {s.state === "skipped" && <span className="sr-only"> (not needed)</span>}
            {s.state === "current" && <span className="sr-only"> (now)</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** "Your turn: …" or "Waiting for …", what comes next, and the whole route. */
export function NextStepCard({ r }: { r: Requisition }) {
  const { user } = useSession()
  const { signOut, signingOut } = useSignOut()
  if (!user) return null
  const s = nextStep(r, { id: user.id, role: user.role })
  const lastOpen = [...r.stages].reverse().find((e) => e.stage !== "REJECTED" && e.stage !== "CANCELLED")?.stage
  const steps = pathSteps(r.stage, r.fulfilment, lastOpen)
  const demo = DEMO_MODE && !s.mine ? demoAccountFor(s.holderRole) : undefined
  const ended = r.stage === "CLOSED" || r.stage === "REJECTED" || r.stage === "CANCELLED"

  return (
    <section
      aria-labelledby="next-step"
      className={cn(
        "mb-4 rounded-xl border p-4",
        s.mine ? "border-sun bg-sun-tint" : ended ? "border-line bg-surface" : "border-brand/25 bg-brand-tint/60",
      )}
    >
      <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">{ended ? "Where it ended" : "Next step"}</p>
      <Heading level="card" as="h2" id="next-step" className="mt-0.5">{s.headline}</Heading>
      <p className="mt-1 text-sm text-ink-body">{s.detail}</p>
      {s.then && <p className="mt-1 text-sm text-ink-muted"><span className="font-medium text-ink-soft">After that: </span>{s.then}</p>}

      {(s.mine && s.link) || demo ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {s.mine && s.link && (
            <Button size="sm" nativeButton={false} render={<Link href={s.link.href} />}>{s.link.label}<RiArrowRightLine aria-hidden /></Button>
          )}
          {demo && (
            <>
              <span className="text-sm text-ink-soft">Demo: this step is done by <b>{demo.name}</b> ({demo.email}).</span>
              <Button
                size="sm"
                variant="outline"
                disabled={signingOut}
                onClick={() => {
                  rememberDemoEmail(demo.email)
                  void signOut(`/login?next=${encodeURIComponent(`/requisitions/${r.id}`)}`)
                }}
              >
                <RiUserSharedLine aria-hidden />Sign in as {demo.label}
              </Button>
            </>
          )}
        </div>
      ) : null}

      <div className="mt-4 border-t border-line/70 pt-3"><PathStrip steps={steps} /></div>
    </section>
  )
}
