import type { AssetStatus, Condition } from "./api/types"

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = { IN_STORE: "In store", RESERVED: "Reserved", IN_USE: "In use", RETIRED: "Retired" }
export const CONDITION_LABELS: Record<Condition, string> = { NEW: "New", GOOD: "Good", FAIR: "Fair", DAMAGED: "Damaged" }
export const CONDITIONS: Condition[] = ["NEW", "GOOD", "FAIR", "DAMAGED"]

const dayNo = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`) / 86_400_000
const dhakaYmd = (d: Date) => new Date(d.getTime() + 6 * 3600_000).toISOString().slice(0, 10)

/** A warranty or useful-life bar: how much is used, and how long is left (D-10: time only). */
export function lifeBar(startYmd: string, endYmd: string, now: Date = new Date()): { used: number; daysLeft: number; label: string } {
  const total = Math.max(1, dayNo(endYmd) - dayNo(startYmd))
  const daysLeft = Math.max(0, dayNo(endYmd) - dayNo(dhakaYmd(now)))
  const used = Math.min(1, Math.max(0, 1 - daysLeft / total))
  const label = daysLeft === 0 ? "Ended" : daysLeft < 60 ? `${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : `${Math.floor(daysLeft / 30.4)} months left`
  return { used, daysLeft, label }
}

/** Purchase date + useful life, clamped to the month's end (matches the server). */
export function usefulLifeEnd(purchaseYmd: string | null, months: number | null): string | null {
  if (!purchaseYmd || !months) return null
  const [y, m, d] = purchaseYmd.split("-").map(Number)
  const last = new Date(Date.UTC(y!, m! - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y!, m! - 1 + months, Math.min(d!, last))).toISOString().slice(0, 10)
}
