"use client"

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { useQuery } from "@tanstack/react-query"
import { Command } from "cmdk"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

import { api } from "@/lib/api/app"
import { useSession } from "@/lib/auth/session-context"
import { useSignOut } from "@/lib/auth/use-sign-out"
import { useToken } from "@/lib/auth/use-token"
import { buildCommands } from "@/lib/commands"
import { visibleNav } from "@/lib/nav"
import { can } from "@/lib/permissions"
import { useUiStore } from "@/lib/stores/ui-store"

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

/**
 * ⌘K / Ctrl+K. cmdk inside the Base UI Dialog (not cmdk's own Radix dialog).
 * No open/close animation: it's used many times a day (emil-design-eng).
 */
export function CommandMenu() {
  const open = useUiStore((s) => s.commandOpen)
  const setOpen = useUiStore((s) => s.setCommandOpen)
  const toggle = useUiStore((s) => s.toggleCommand)
  const router = useRouter()
  const { permissions } = useSession()
  const token = useToken()
  const { signOut } = useSignOut()
  const [search, setSearch] = useState("")
  const q = useDebounced(search.trim(), 250)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [toggle])

  const commands = useMemo(() => buildCommands(permissions, visibleNav(permissions), { onSignOut: () => void signOut() }), [permissions, signOut])
  const canSearchUsers = can(permissions, "user.manage")
  const people = useQuery({
    queryKey: ["cmdk-users", q],
    queryFn: () => api.users(token, { q }),
    enabled: open && canSearchUsers && q.length >= 2,
  })

  const run = (c: (typeof commands)[number]) => {
    setOpen(false)
    setSearch("")
    if (c.run) c.run()
    else if (c.href) router.push(c.href)
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/30" data-command-menu />
        <DialogPrimitive.Popup data-command-menu className="fixed top-[12vh] left-1/2 z-50 w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-xl ring-1 ring-foreground/10">
          <DialogPrimitive.Title className="sr-only">Command menu</DialogPrimitive.Title>
          <Command label="Command menu" shouldFilter>
            <Command.Input value={search} onValueChange={setSearch} placeholder="Go to a page, find a person, or run an action…" className="h-12 w-full border-b border-line bg-transparent px-4 text-sm outline-none" />
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-center text-sm text-ink-muted">No matches.</Command.Empty>
              {(["Go to", "Actions"] as const).map((group) => (
                <Command.Group key={group} heading={group} className="mb-1 text-xs text-ink-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                  {commands.filter((c) => c.group === group).map((c) => (
                    <Command.Item key={c.id} value={`${c.label} ${c.keywords.join(" ")}`} onSelect={() => run(c)} className="cursor-pointer rounded-md px-2.5 py-2 text-sm text-ink data-[selected=true]:bg-surface-sunken">
                      {c.label}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
              {canSearchUsers && (people.data?.users.length ?? 0) > 0 && (
                <Command.Group heading="People" className="text-xs text-ink-muted [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
                  {people.data!.users.slice(0, 8).map((u) => (
                    <Command.Item key={u.id} value={`${u.fullName} ${u.email} ${u.idCode}`} onSelect={() => run({ id: u.id, label: u.fullName, group: "Go to", keywords: [], href: `/admin/users/${u.id}` })} className="cursor-pointer rounded-md px-2.5 py-2 text-sm text-ink data-[selected=true]:bg-surface-sunken">
                      {u.fullName} <span className="text-ink-muted">· {u.idCode} · {u.department.name}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
