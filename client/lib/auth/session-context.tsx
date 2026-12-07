"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import { getMe, logout as apiLogout } from "@/lib/api/auth"
import type { PublicUser } from "@/lib/api/types"
import { onSessionRenewed, renewOnLoad, renewSession } from "@/lib/auth/token-refresh"
import type { PermissionKey } from "@/lib/permissions"

type SessionStatus = "loading" | "authenticated" | "unauthenticated"

interface SessionContextValue {
  user: PublicUser | null
  accessToken: string | null
  /** From GET /api/auth/me. Used only to show or hide navigation; the server decides. */
  permissions: ReadonlySet<PermissionKey>
  /**
   * True once `permissions` really came from the server. After sign-in the person is "authenticated" a
   * moment before their permissions arrive; anything that turns people away from a page must wait for this.
   */
  permissionsReady: boolean
  status: SessionStatus
  setSession: (accessToken: string, user: PublicUser) => void
  clearSession: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)
const NONE: ReadonlySet<PermissionKey> = new Set()

/**
 * The access token lives only in memory (HRMS pattern); on load the refresh
 * cookie is exchanged for one. Permissions are re-read whenever the token
 * changes, so a grant shows up at the next renewal without a reload.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [permissions, setPermissions] = useState<ReadonlySet<PermissionKey>>(NONE)
  const [permissionsReady, setPermissionsReady] = useState(false)
  const [status, setStatus] = useState<SessionStatus>("loading")

  useEffect(() => {
    let cancelled = false
    const stop = onSessionRenewed((result) => {
      if (cancelled) return
      if (result.ok) {
        setAccessToken(result.accessToken)
        setUser(result.user)
        setStatus("authenticated")
      } else {
        setAccessToken(null)
        setUser(null)
        setPermissions(NONE)
        setPermissionsReady(false)
        setStatus("unauthenticated")
      }
    })
    renewOnLoad(renewSession).then((result) => {
      if (!cancelled && !result.ok) setStatus("unauthenticated")
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  useEffect(() => {
    if (!accessToken) return
    let cancelled = false
    getMe(accessToken)
      .then((me) => {
        if (cancelled) return
        setPermissions(new Set(me.permissions))
        setPermissionsReady(true)
      })
      .catch(() => {
        // Not known: never treat an empty list from a failed lookup as "no access" (that would lock everyone out).
        if (cancelled) return
        setPermissions(NONE)
        setPermissionsReady(false)
      })
    return () => {
      cancelled = true
    }
  }, [accessToken])

  const setSession = useCallback((token: string, sessionUser: PublicUser) => {
    setAccessToken(token)
    setUser(sessionUser)
    setStatus("authenticated")
  }, [])

  const clearSession = useCallback(async () => {
    await apiLogout().catch(() => {})
    setAccessToken(null)
    setUser(null)
    setPermissions(NONE)
    setPermissionsReady(false)
    setStatus("unauthenticated")
  }, [])

  const value = useMemo(
    () => ({ user, accessToken, permissions, permissionsReady, status, setSession, clearSession }),
    [user, accessToken, permissions, permissionsReady, status, setSession, clearSession]
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error("useSession must be used within a SessionProvider")
  return ctx
}
