const bdt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** BDT only (D-12), Bangladeshi digit grouping: ৳ 1,25,000.00. Same as the PO PDF. */
export function formatBdt(amount: string | number): string {
  return `৳\u00a0${bdt.format(Number(amount))}`
}

/** The cheapest quotation (lowest total; on a tie the earlier one). Null when amounts are hidden. */
export function cheapest(quotes: { id: string; totalPrice?: string; createdAt: string }[]): string | null {
  let best: { id: string; total: number; createdAt: string } | null = null
  for (const q of quotes) {
    if (q.totalPrice === undefined) return null
    const total = Number(q.totalPrice)
    if (!best || total < best.total || (total === best.total && q.createdAt < best.createdAt)) best = { id: q.id, total, createdAt: q.createdAt }
  }
  return best?.id ?? null
}
