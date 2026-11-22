import prisma from "../config/prisma"
import type { Prisma } from "../generated/prisma/client"
import { writeAudit } from "./audit"
import { SETTING_DEFAULTS, SETTING_SCHEMAS, type SettingKey, type SettingValue } from "./settings"

type Db = Pick<Prisma.TransactionClient, "setting">

/** The stored value if it still passes its schema, otherwise the default. */
export async function getSetting<K extends SettingKey>(key: K, db: Db = prisma): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } })
  if (!row) return SETTING_DEFAULTS[key]
  const parsed = SETTING_SCHEMAS[key].safeParse(row.value)
  return (parsed.success ? parsed.data : SETTING_DEFAULTS[key]) as SettingValue<K>
}

export async function getAllSettings(): Promise<Record<SettingKey, unknown>> {
  const keys = Object.keys(SETTING_SCHEMAS) as SettingKey[]
  const entries = await Promise.all(keys.map(async (k) => [k, await getSetting(k)] as const))
  return Object.fromEntries(entries) as Record<SettingKey, unknown>
}

/** Validates, saves and audits in one transaction. */
export async function setSetting(key: SettingKey, value: unknown, actorId: string): Promise<void> {
  const parsed = SETTING_SCHEMAS[key].parse(value) as Prisma.InputJsonValue
  await prisma.$transaction(async (tx) => {
    const before = await getSetting(key, tx)
    await tx.setting.upsert({
      where: { key },
      update: { value: parsed, updatedBy: actorId },
      create: { key, value: parsed, updatedBy: actorId },
    })
    await writeAudit(tx, {
      entity: "SETTING",
      entityId: key,
      action: "UPDATE",
      changedBy: actorId,
      before: { value: before as Prisma.InputJsonValue },
      after: { value: parsed },
    })
  })
}
