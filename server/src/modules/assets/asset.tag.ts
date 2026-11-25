/** RG-AST-00001 (D-14). nextNumber("AST") issues the number; this is the shape. */
export function formatAssetTag(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(5, "0")}`
}

/** Calendar months on the Dhaka date, clamped to the month's last day (31 Jan + 1 → 28 Feb). */
export function addMonthsDhaka(d: Date, months: number): Date {
  const OFFSET = 6 * 3600_000
  const local = new Date(d.getTime() + OFFSET)
  const y = local.getUTCFullYear()
  const m = local.getUTCMonth() + months
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const day = Math.min(local.getUTCDate(), lastDay)
  const out = new Date(Date.UTC(y, m, day, local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds(), local.getUTCMilliseconds()))
  return new Date(out.getTime() - OFFSET)
}
