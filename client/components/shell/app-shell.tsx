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
import { cn } from "@/lib/utils"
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

  const account = (onBrand: boolean) => (
    <div className={cn("border-t pt-3", onBrand ? "border-white/15" : "border-line")}>
      <div className={cn("truncate text-sm font-medium", onBrand ? "text-white" : "text-ink")}>{me.name}</div>
      <div className={cn("truncate text-xs", onBrand ? "text-white/70" : "text-ink-muted")}>{me.subtitle}</div>
      <div className="mt-2 flex gap-3 text-xs">
        <Link href="/change-password" className={cn("inline-flex min-h-11 items-center md:min-h-0", onBrand ? "text-white/70 hover:text-white" : "text-ink-muted hover:text-ink")}>Change password</Link>
        <button type="button" onClick={() => void signOut()} disabled={signingOut} className={cn("inline-flex min-h-11 items-center md:min-h-0", onBrand ? "text-white/70 hover:text-white" : "text-ink-muted hover:text-ink")}>
          Sign out
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-svh w-full">
      {/* The band: Rising's deep green carries the logo (Sunrise direction). */}
      <aside data-band className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-7 bg-brand-deep px-3 py-5 md:flex print:hidden">
        <Link href="/" aria-label="Rising Group Assets home" className="px-2.5"><BrandLogo onBrand className="h-11" /></Link>
        <NavList items={items} onBrand />
        <div className="mt-auto px-2.5">{account(true)}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phones: the band moves to the top bar. Desktop: a plain white bar beside the green sidebar. */}
        <header data-band-sm className="sticky top-0 z-30 flex h-14 items-center print:hidden gap-2 bg-brand-deep px-3 md:border-b md:border-line md:bg-surface md:px-4">
          <button type="button" aria-label="Open menu" onClick={() => setDrawerOpen(true)} className="inline-flex size-11 items-center justify-center rounded-lg text-white hover:bg-white/10 md:hidden">
            <RiMenuLine className="size-5" />
          </button>
          <Link href="/" aria-label="Rising Group Assets home" className="md:hidden"><BrandLogo onBrand showProduct={false} className="h-8" /></Link>
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="ml-auto hidden h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-ink-muted hover:text-ink md:inline-flex"
          >
            <RiSearchLine className="size-4" /> Search or jump to…
            <kbd className="ml-4 inline-flex items-center gap-0.5 rounded border border-line px-1 text-caption"><RiCommandLine className="size-3" />K</kbd>
          </button>
          <button type="button" aria-label="Search" onClick={() => setCommandOpen(true)} className="ml-auto inline-flex size-11 items-center justify-center rounded-lg text-white hover:bg-white/10 md:hidden">
            <RiSearchLine className="size-5" />
          </button>
          <NotificationBell />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 print:max-w-none print:p-0">{children}</main>
      </div>

      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="md:hidden">
          <DrawerTitle className="sr-only">Menu</DrawerTitle>
          <div className="flex flex-col gap-4">
            <NavList items={items} onNavigate={() => setDrawerOpen(false)} />
            {account(false)}
          </div>
        </DrawerContent>
      </Drawer>
      <CommandMenu />
    </div>
  )
}
