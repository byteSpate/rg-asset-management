"use client"

import { RiCommandLine, RiMenuLine, RiSearchLine } from "@remixicon/react"
import Link from "next/link"
import { useState } from "react"

import { BrandLogo } from "@/components/brand/brand"
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer"
import { useSession } from "@/lib/auth/session-context"
import { useIdentity } from "@/lib/auth/use-identity"
import { useSignOut } from "@/lib/auth/use-sign-out"
import { visibleNav } from "@/lib/nav"
import { useUiStore } from "@/lib/stores/ui-store"

import { CommandMenu } from "./command-menu"
import { NavList } from "./nav"
import { NotificationBell } from "./notification-bell"

/**
 * One shell for every role: the sidebar shows only the sections this person's
 * permissions allow. Below 768 px the sidebar becomes a bottom drawer.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { permissions } = useSession()
  const me = useIdentity()
  const { signOut, signingOut } = useSignOut()
  const setCommandOpen = useUiStore((s) => s.setCommandOpen)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const items = visibleNav(permissions)

  const account = (
    <div className="border-t border-line pt-3">
      <div className="truncate text-sm font-medium text-ink">{me.name}</div>
      <div className="truncate text-xs text-ink-muted">{me.subtitle}</div>
      <div className="mt-2 flex gap-3 text-xs">
        <Link href="/change-password" className="text-ink-muted hover:text-ink">Change password</Link>
        <button type="button" onClick={() => void signOut()} disabled={signingOut} className="text-ink-muted hover:text-ink">
          Sign out
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-svh w-full">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-6 border-r border-line bg-surface px-3 py-5 md:flex">
        <Link href="/" className="px-2.5"><BrandLogo className="text-base" /></Link>
        <NavList items={items} />
        <div className="mt-auto px-2.5">{account}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/95 px-4 backdrop-blur">
          <button type="button" aria-label="Open menu" onClick={() => setDrawerOpen(true)} className="inline-flex size-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-sunken md:hidden">
            <RiMenuLine className="size-5" />
          </button>
          <Link href="/" className="md:hidden"><BrandLogo className="text-sm" /></Link>
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="ml-auto hidden h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-ink-muted hover:text-ink sm:inline-flex"
          >
            <RiSearchLine className="size-4" /> Search or jump to…
            <kbd className="ml-4 inline-flex items-center gap-0.5 rounded border border-line px-1 text-caption"><RiCommandLine className="size-3" />K</kbd>
          </button>
          <button type="button" aria-label="Search" onClick={() => setCommandOpen(true)} className="ml-auto inline-flex size-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-sunken sm:hidden">
            <RiSearchLine className="size-5" />
          </button>
          <NotificationBell />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8">{children}</main>
      </div>

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="md:hidden">
          <DrawerTitle className="sr-only">Menu</DrawerTitle>
          <div className="flex flex-col gap-4">
            <NavList items={items} onNavigate={() => setDrawerOpen(false)} />
            {account}
          </div>
        </DrawerContent>
      </Drawer>
      <CommandMenu />
    </div>
  )
}
