/**
 * Rising Group works in Dhaka time. Dates are stored in UTC; anything that
 * depends on "which day / which year" — yearly number series, days waiting —
 * is computed in Asia/Dhaka, never in the server's own zone (Vercel is UTC).
 */
export const DHAKA_TZ = "Asia/Dhaka"

const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: DHAKA_TZ, year: "numeric", month: "2-digit", day: "2-digit" })

/** `YYYY-MM-DD` of the Dhaka calendar day containing `d`. */
export function dhakaDateKey(d: Date): string {
  return ymd.format(d)
}

export function dhakaYear(d: Date): number {
  return Number(dhakaDateKey(d).slice(0, 4))
}
