"use client"

import NumberFlow from "@number-flow/react"
import { RiNotification3Line } from "@remixicon/react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"

import { api } from "@/lib/api/app"
import { useToken } from "@/lib/auth/use-token"

export function NotificationBell() {
  const token = useToken()
  const { data } = useQuery({ queryKey: ["unread-count"], queryFn: () => api.unreadCount(token), enabled: !!token, refetchInterval: 60_000 })
  const count = data?.count ?? 0
  return (
    <Link href="/notifications" aria-label={count ? `${count} unread notifications` : "Notifications"} className="relative inline-flex size-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-sunken hover:text-ink">
      <RiNotification3Line className="size-5" aria-hidden />
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-4.5 rounded-full bg-destructive px-1 text-center text-caption leading-4.5 font-semibold text-white tabular-nums">
          <NumberFlow value={count} />
        </span>
      )}
    </Link>
  )
}
