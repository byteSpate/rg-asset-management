"use client"

import { ROLE_LABELS } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"

export interface Identity {
  name: string
  initials: string
  email: string
  subtitle: string
  roleLabel: string
  loading: boolean
}

export function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase()
}

/** Who is signed in, for the header menu and sidebar footer. */
export function useIdentity(): Identity {
  const { user, status } = useSession()
  const name = user?.fullName ?? ""
  const roleLabel = user ? ROLE_LABELS[user.role] : ""
  return {
    name,
    initials: name ? initialsFrom(name) : "",
    email: user?.email ?? "",
    subtitle: user ? `${roleLabel} · ${user.departmentName}` : "",
    roleLabel,
    loading: status === "loading",
  }
}
