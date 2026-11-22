import type { Access } from "../../core/permissions.service"

/** One row on a person's "Waiting for me" home (01-product-design §7). */
export interface WaitingItem {
  kind: string
  refNo: string
  title: string
  stageLabel: string
  /** ISO time it arrived with this person; days waiting is counted from here. */
  since: string
  href: string
}

export interface WaitingContext {
  userId: string
  access: Access
}

type Provider = (ctx: WaitingContext) => Promise<WaitingItem[]>
const providers: Provider[] = []

/** Each phase adds its queue (P1 requisitions, P2 quotes/POs, …). */
export function registerWaitingProvider(fn: Provider): void {
  providers.push(fn)
}

export function __resetProvidersForTests(): void {
  providers.length = 0
}

/** Oldest first. One failing provider is logged and skipped, never empties the list. */
export async function collectWaiting(ctx: WaitingContext): Promise<WaitingItem[]> {
  const results = await Promise.allSettled(providers.map((p) => p(ctx)))
  const items: WaitingItem[] = []
  for (const r of results) {
    if (r.status === "fulfilled") items.push(...r.value)
    else console.error("[waiting] provider failed", r.reason)
  }
  return items.sort((a, b) => a.since.localeCompare(b.since))
}
