"use client"

import NumberFlow from "@number-flow/react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"

import { Heading } from "@/components/ds/heading"
import { CARD, PageHeader } from "@/components/shell/page"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api/app"
import { useIdentity } from "@/lib/auth/use-identity"
import { useToken } from "@/lib/auth/use-token"
import { daysSince } from "@/lib/dates"

/** "Waiting for me": everything this person must act on, oldest first (01-product-design §7). */
export default function HomePage() {
  const token = useToken()
  const me = useIdentity()
  const { data, isLoading } = useQuery({ queryKey: ["waiting"], queryFn: () => api.waiting(token), refetchInterval: 60_000 })
  const items = data?.items ?? []

  return (
    <>
      <PageHeader title={`Hello, ${me.name.split(" ")[0] ?? ""}`} subtitle={me.subtitle} />
      <section className={CARD}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Heading level="card">Waiting for me</Heading>
          <span className="rounded-full bg-surface-sunken px-2 text-xs font-semibold text-ink tabular-nums"><NumberFlow value={items.length} /></span>
        </div>
        {isLoading ? (
          <div className="space-y-2 p-4"><Skeleton className="h-6" /><Skeleton className="h-6" /></div>
        ) : items.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">Nothing is waiting for you.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-xs text-ink-muted">
                <tr><th className="px-4 py-2 font-medium">Ref</th><th className="px-4 py-2 font-medium">Title</th><th className="px-4 py-2 font-medium">Stage</th><th className="px-4 py-2 text-right font-medium">Days</th></tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={`${i.kind}-${i.refNo}`} className="border-t border-line hover:bg-surface-sunken/60">
                    <td className="px-4 py-2.5 font-medium whitespace-nowrap"><Link href={i.href} className="hover:underline">{i.refNo}</Link></td>
                    <td className="px-4 py-2.5">{i.title}</td>
                    <td className="px-4 py-2.5 text-ink-muted">{i.stageLabel}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{daysSince(i.since)}</td>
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
