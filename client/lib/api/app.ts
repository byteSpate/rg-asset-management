import { apiFetch } from "./client"
import type { AppNotification, Department, Role, UserAccount, UserDetail, WaitingItem } from "./types"
import type { PermissionKey } from "@/lib/permissions"

type T = string

export const api = {
  waiting: (t: T) => apiFetch<{ items: WaitingItem[] }>("/api/dashboard/waiting", { accessToken: t }),

  notifications: (t: T, unread = false) => apiFetch<{ notifications: AppNotification[] }>(`/api/notifications?limit=50${unread ? "&unread=1" : ""}`, { accessToken: t }),
  unreadCount: (t: T) => apiFetch<{ count: number }>("/api/notifications/unread-count", { accessToken: t }),
  markRead: (t: T, id: string) => apiFetch<void>(`/api/notifications/${id}/read`, { method: "POST", accessToken: t }),
  markAllRead: (t: T) => apiFetch<void>("/api/notifications/read-all", { method: "POST", accessToken: t }),

  departments: (t: T, all = false) => apiFetch<{ departments: Department[] }>(`/api/departments${all ? "?all=1" : ""}`, { accessToken: t }),
  createDepartment: (t: T, body: { code: string; name: string }) => apiFetch<{ department: Department }>("/api/departments", { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateDepartment: (t: T, id: string, body: Partial<Department>) => apiFetch<{ department: Department }>(`/api/departments/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),

  users: (t: T, f: { q?: string; departmentId?: string; role?: Role | ""; active?: string }) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v))
    return apiFetch<{ users: UserAccount[] }>(`/api/users?${p}`, { accessToken: t })
  },
  user: (t: T, id: string) => apiFetch<{ user: UserDetail }>(`/api/users/${id}`, { accessToken: t }),
  createUser: (t: T, body: Record<string, unknown>) => apiFetch<{ user: UserAccount }>("/api/users", { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateUser: (t: T, id: string, body: Record<string, unknown>) => apiFetch<{ user: UserAccount }>(`/api/users/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),
  deactivate: (t: T, id: string) => apiFetch<void>(`/api/users/${id}/deactivate`, { method: "POST", accessToken: t }),
  reactivate: (t: T, id: string) => apiFetch<void>(`/api/users/${id}/reactivate`, { method: "POST", accessToken: t }),
  resendInvite: (t: T, id: string) => apiFetch<void>(`/api/users/${id}/resend-invite`, { method: "POST", accessToken: t }),
  setPermission: (t: T, id: string, key: PermissionKey, granted: boolean | null) =>
    apiFetch<void>(`/api/users/${id}/permissions/${key}`, { method: "PUT", accessToken: t, body: JSON.stringify({ granted }) }),
  sendPendingInvites: (t: T) => apiFetch<{ sent: number; remaining: number }>("/api/users/invites/send-pending", { method: "POST", accessToken: t }),

  settings: (t: T) => apiFetch<{ settings: Record<string, unknown> }>("/api/settings", { accessToken: t }),
  saveSetting: (t: T, key: string, value: unknown) => apiFetch<void>(`/api/settings/${key}`, { method: "PUT", accessToken: t, body: JSON.stringify({ value }) }),
  settingsHealth: (t: T) => apiFetch<{ missingHolders: PermissionKey[]; departmentsWithoutReviewer: { id: string; name: string }[] }>("/api/settings/health", { accessToken: t }),
}

/** Multipart import calls (preview/commit). The file is a small sheet, ≤ 2 MB. */
export async function uploadImport<R>(t: T, path: "preview" | "commit", file: File): Promise<R> {
  const form = new FormData()
  form.append("file", file)
  const res = await fetch(`/api/users/import/${path}`, { method: "POST", body: form, headers: { Authorization: `Bearer ${t}` }, credentials: "include" })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const { error, ...details } = body as Record<string, unknown>
    const { ApiError } = await import("./client")
    throw new ApiError(res.status, typeof error === "string" ? error : "Upload failed", details)
  }
  return body as R
}
