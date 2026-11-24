import { z } from "zod"

import { Role } from "../generated/prisma/enums"

/**
 * Every admin-editable setting, with its default and its validation. The SRS
 * §8 open points live here so Rising can change them during the pilot without
 * a deploy (03-decisions D-14, D-22, D-23).
 */
export const SETTING_SCHEMAS = {
  "warranty.reminderDays": z.array(z.int().min(1).max(365)).min(1).max(5),
  "warranty.recipientRoles": z.array(z.enum(Role)).min(1),
  "tracking.stuckDays": z.int().min(1).max(60),
  "format.assetTagPrefix": z.string().trim().regex(/^[A-Z0-9-]{2,16}$/, "Use 2–16 capital letters, digits or dashes"),
  "format.userCodePrefix": z.string().trim().regex(/^[A-Z0-9-]{2,16}$/, "Use 2–16 capital letters, digits or dashes"),
  "po.defaultDeliveryAddress": z.string().trim().min(5).max(300),
  // Internal: written by the heartbeat job, never by the Settings screen.
  "jobs.lastHeartbeat": z.string().nullable(),
} as const

export type SettingKey = keyof typeof SETTING_SCHEMAS
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTING_SCHEMAS)[K]>

export const SETTING_DEFAULTS: { [K in SettingKey]: SettingValue<K> } = {
  "warranty.reminderDays": [30, 7],
  "warranty.recipientRoles": ["IT_MANAGER", "IT_OFFICER"],
  "tracking.stuckDays": 3,
  "format.assetTagPrefix": "RG-AST",
  "format.userCodePrefix": "RG-U",
  "po.defaultDeliveryAddress": "Rising Group, IT Store, Dhaka",
  "jobs.lastHeartbeat": null,
}

/** Keys the system writes itself; PUT /api/settings refuses them. */
const INTERNAL_KEYS: ReadonlySet<string> = new Set(["jobs.lastHeartbeat"])

export function isEditableSetting(key: string): key is SettingKey {
  return Object.prototype.hasOwnProperty.call(SETTING_SCHEMAS, key) && !INTERNAL_KEYS.has(key)
}
