/** Rising Group works in Dhaka time; every day count and date label uses it (D-26). */
export const DHAKA_TZ = "Asia/Dhaka"

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: DHAKA_TZ, year: "numeric", month: "2-digit", day: "2-digit" })
const label = new Intl.DateTimeFormat("en-GB", { timeZone: DHAKA_TZ, day: "numeric", month: "short", year: "numeric" })

const clock = new Intl.DateTimeFormat("en-US", { timeZone: DHAKA_TZ, hour: "numeric", minute: "2-digit", hour12: true })

function dhakaDayNumber(d: Date): number {
  const [y, m, day] = dayKey.format(d).split("-").map(Number)
  return Date.UTC(y!, m! - 1, day!) / 86_400_000
}

/** Whole Dhaka calendar days from `iso` to `now` (0 = same day). Never negative. */
export function daysSince(iso: string, now: Date = new Date()): number {
  return Math.max(0, dhakaDayNumber(now) - dhakaDayNumber(new Date(iso)))
}

/** `22 Nov 2026`. */
export function formatDate(iso: string): string {
  return label.format(new Date(iso))
}

/** `22 Nov 2026, 3:45 PM`: when something was done, Dhaka time, 12-hour clock, no seconds. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  const parts = clock.formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ""
  return `${label.format(d)}, ${get("hour")}:${get("minute")} ${get("dayPeriod").toUpperCase()}`
}

/** "today", "1 day", "4 days": how long something has waited. */
export function waitedLabel(iso: string, now: Date = new Date()): string {
  const n = daysSince(iso, now)
  return n === 0 ? "today" : n === 1 ? "1 day" : `${n} days`
}
