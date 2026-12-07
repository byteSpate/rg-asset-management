"use client"

import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"
import { toast } from "sonner"

import { AppShell } from "@/components/shell/app-shell"
import { loginPathFor } from "@/lib/auth/return-to"
import { useSession } from "@/lib/auth/session-context"
import { canOpen } from "@/lib/nav"

/**
 * Signed-in area. A temporary password must be changed before anything else.
 * A page the person's role can't use sends them home with a short note, instead of opening it broken
 * ("could not load … check your connection"). The server still decides every request.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status, user, permissions, permissionsReady } = useSession()
  const router = useRouter()
  const pathname = usePathname()

  const allowed = !permissionsReady || canOpen(pathname, permissions)

  useEffect(() => {
    if (status === "authenticated" && permissionsReady && !allowed) {
      toast("You don't have access to that page.", { id: "no-access" })
      router.replace("/")
      return
    }
    if (status === "unauthenticated") router.replace(loginPathFor(pathname, window.location.search))
    else if (status === "authenticated" && user?.mustChangePassword) router.replace(`/change-password?next=${encodeURIComponent(pathname)}`)
  }, [status, user, router, pathname, permissionsReady, allowed])

  // While being sent home, show nothing of the page: it would only start requests it can't make.
  if (status !== "authenticated" || user?.mustChangePassword || !allowed) {
    return <div className="flex min-h-svh items-center justify-center text-sm text-ink-muted">Loading…</div>
  }
  return <AppShell>{children}</AppShell>
}
