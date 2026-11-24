"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import type { NavItem } from "@/lib/nav"
import { cn } from "@/lib/utils"

/** `onBrand`: the deep-green band (desktop sidebar). Otherwise light (the phone drawer). */
export function NavList({ items, onNavigate, onBrand = false }: { items: NavItem[]; onNavigate?: () => void; onBrand?: boolean }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`)
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors duration-150 md:min-h-0",
              onBrand
                ? active ? "bg-surface text-brand-deep" : "text-white/80 hover:bg-white/10 hover:text-white"
                : active ? "bg-brand-strong text-surface" : "text-ink-muted hover:bg-surface-sunken hover:text-ink"
            )}
          >
            <Icon className="size-4.5" aria-hidden />
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
