import { apiFetch } from "./client"
import type { LoginResponse, MeResponse, PublicUser, SessionView } from "./types"

export function login(email: string, password: string): Promise<LoginResponse> {
  return apiFetch<LoginResponse>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) })
}

export function logout(): Promise<void> {
  return apiFetch<void>("/api/auth/logout", { method: "POST" })
}

export function getMe(accessToken: string): Promise<MeResponse> {
  return apiFetch<MeResponse>("/api/auth/me", { accessToken })
}

/** Always succeeds for a well-formed email: the server never says whether an account exists. */
export function forgotPassword(email: string): Promise<void> {
  return apiFetch<void>("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) })
}

export function resetPassword(token: string, newPassword: string): Promise<void> {
  return apiFetch<void>("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token, newPassword }) })
}

export function changePassword(accessToken: string, currentPassword: string, newPassword: string): Promise<{ accessToken: string; user: PublicUser }> {
  return apiFetch("/api/auth/change-password", { method: "POST", accessToken, body: JSON.stringify({ currentPassword, newPassword }) })
}

export function listSessions(accessToken: string): Promise<{ sessions: SessionView[] }> {
  return apiFetch("/api/auth/sessions", { accessToken })
}
