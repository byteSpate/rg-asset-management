"use client"

import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"

import { AppShell } from "@/components/shell/app-shell"
import { loginPathFor } from "@/lib/auth/return-to"
import { useSession } from "@/lib/auth/session-context"

/** Signed-in area. A temporary password must be changed before anything else. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status, user } = useSession()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (status === "unauthenticated") router.replace(loginPathFor(pathname, window.location.search))
    else if (status === "authenticated" && user?.mustChangePassword) router.replace(`/change-password?next=${encodeURIComponent(pathname)}`)
  }, [status, user, router, pathname])

  if (status !== "authenticated" || user?.mustChangePassword) {
    return <div className="flex min-h-svh items-center justify-center text-sm text-ink-muted">Loading…</div>
  }
  return <AppShell>{children}</AppShell>
}
