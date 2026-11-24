import type { WaitingItem } from "./api/types"

/** Adds `value` if missing, removes it if present. Used by checkbox groups that save a list. */
export function toggleInList<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

/** The setup warnings ("No one can …") from the waiting list: one source, one wording, for Home and Settings. */
export function setupItems(items: readonly WaitingItem[]): WaitingItem[] {
  return items.filter((i) => i.kind === "SETUP")
}

export function inviteStatus(u: { inviteSentAt: string | null; lastLoginAt: string | null }): string {
  if (u.lastLoginAt) return "Signed in"
  return u.inviteSentAt ? "Invite sent" : "Not sent"
}

/** True when every waiting item is a setup warning; Home then hides the Stage and Days columns, which would repeat one value. */
export function onlySetup(items: readonly WaitingItem[]): boolean {
  return items.length > 0 && items.every((i) => i.kind === "SETUP")
}
