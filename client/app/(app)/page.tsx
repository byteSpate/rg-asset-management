"use client"

import NumberFlow from "@number-flow/react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"

import { SunArc } from "@/components/brand/brand"
import { Heading } from "@/components/ds/heading"
import { CARD, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { onlySetup } from "@/lib/admin"
import { api } from "@/lib/api/app"
import { useIdentity } from "@/lib/auth/use-identity"
import { useToken } from "@/lib/auth/use-token"
import { useSession } from "@/lib/auth/session-context"
import { daysSince } from "@/lib/dates"
import { DEMO_MODE, ROLE_GUIDE, whatToDo } from "@/lib/guide"

/** "Waiting for me": everything this person must act on, oldest first (01-product-design §7). */
export default function HomePage() {
  const token = useToken()
  const me = useIdentity()
  const { data, isLoading } = useQuery({ queryKey: ["waiting"], queryFn: () => api.waiting(token), refetchInterval: 60_000 })
  const items = data?.items ?? []
  const setupOnly = onlySetup(items)
  const { user } = useSession()
  const guide = user ? ROLE_GUIDE[user.role] : null

  return (
    <>
      <PageHeader title={`Hello, ${me.name.split(" ")[0] ?? ""}`} subtitle={me.subtitle} />
      {guide && (
        <section aria-label="Your part" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-brand/25 bg-brand-tint/60 p-4">
          <div className="min-w-0 flex-1 basis-72">
            <p className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Your part</p>
            <p className="mt-0.5 text-sm text-ink-body">{guide.does}</p>
            {DEMO_MODE && (
              <p className="mt-2 text-sm text-ink-soft">
                Demo tip: open any requisition and the <b>Next step</b> box tells you whose turn it is. Use its <b>Sign in as…</b> button to switch to that person and carry on.
              </p>
            )}
          </div>
          {guide.cta && <Button nativeButton={false} render={<Link href={guide.cta.href} />}>{guide.cta.label}</Button>}
        </section>
      )}
      <section className={CARD}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <SunArc />
          <Heading level="card">Waiting for me</Heading>
          <span className="rounded-full bg-sun px-2 text-xs font-bold text-ink tabular-nums"><NumberFlow value={items.length} /></span>
        </div>
        {isLoading ? (
          <div className="space-y-2 p-4"><Skeleton className="h-6" /><Skeleton className="h-6" /></div>
        ) : items.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-ink-muted">
            <p className="font-medium text-ink-soft">Nothing is waiting for you right now.</p>
            <p className="mt-1">When something needs you, it appears here and you get a notification.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={setupOnly ? "w-full text-sm" : "w-full min-w-[32rem] text-sm"}>
              <thead className="text-left text-xs text-ink-muted">
                <tr><th className="px-4 py-2 font-medium">Ref</th><th className="px-4 py-2 font-medium">Title</th>{!setupOnly && <><th className="px-4 py-2 font-medium">What to do</th><th className="px-4 py-2 text-right font-medium">Days</th></>}</tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={`${i.kind}-${i.refNo}`} className="border-t border-line hover:bg-surface-sunken/60">
                    <td className="px-4 py-2.5 font-mono font-medium whitespace-nowrap"><span className="inline-flex items-center gap-2"><SunArc className="h-2 w-4 shrink-0" /><Link href={i.href} className="text-brand-strong underline-offset-4 hover:underline">{i.refNo}</Link></span></td>
                    <td className="px-4 py-2.5">{i.title}</td>
                    {!setupOnly && <>
                      <td className="px-4 py-2.5 font-medium text-ink-soft">{whatToDo(i.kind, i.stageLabel)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{daysSince(i.since)}</td>
                    </>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
