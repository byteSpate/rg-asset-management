import type { Prisma } from "../generated/prisma/client"
import { dhakaYear } from "./clock"
import { getSetting } from "./settings.service"

export type IdSeries = "REQ" | "PO" | "GRN" | "AST" | "VEN" | "USR"

const YEARLY: ReadonlySet<IdSeries> = new Set(["REQ", "PO", "GRN"])

/**
 * Transactional human numbers (D-14), the HRMS IdCounter mechanism: the
 * counter row is incremented in the caller's transaction, so two saves at the
 * same moment never share a number. A rolled-back save can leave a gap; a
 * number is never issued twice.
 *
 *   REQ/PO/GRN → `REQ-2026-0001` (series restarts each Dhaka year)
 *   AST        → `RG-AST-00001`  (prefix from settings)
 *   VEN        → `V-0001`
 *   USR        → `RG-U-0001`     (prefix from settings)
 */
export async function nextNumber(
  tx: Pick<Prisma.TransactionClient, "idCounter" | "setting">,
  series: IdSeries,
  now: Date = new Date()
): Promise<string> {
  const year = dhakaYear(now)
  const key = YEARLY.has(series) ? `${series}-${year}` : series
  const counter = await tx.idCounter.upsert({
    where: { id: key },
    update: { value: { increment: 1 } },
    create: { id: key, value: 1 },
  })
  const n = counter.value
  switch (series) {
    case "REQ":
    case "PO":
    case "GRN":
      return `${series}-${year}-${String(n).padStart(4, "0")}`
    case "AST":
      return `${await getSetting("format.assetTagPrefix", tx)}-${String(n).padStart(5, "0")}`
    case "VEN":
      return `V-${String(n).padStart(4, "0")}`
    case "USR":
      return `${await getSetting("format.userCodePrefix", tx)}-${String(n).padStart(4, "0")}`
  }
}
