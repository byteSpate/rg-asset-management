import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

import type { Role } from "@/lib/api/types"

import { browserStorage } from "./ui-store"

/** The Users list's filters. Feeds the TanStack Query key; never a copy of the results (D-32). */
export interface UsersFilter {
  q: string
  departmentId: string
  role: Role | ""
  active: "true" | "false" | ""
  set: (patch: Partial<Omit<UsersFilter, "set" | "reset">>) => void
  reset: () => void
}

const EMPTY = { q: "", departmentId: "", role: "" as const, active: "true" as const }

export const useUsersFilterStore = create<UsersFilter>()(
  persist(
    (set) => ({ ...EMPTY, set: (patch) => set(patch), reset: () => set(EMPTY) }),
    { name: "rg-users-filter", storage: createJSONStorage(() => browserStorage), partialize: ({ q, departmentId, role, active }) => ({ q, departmentId, role, active }) }
  )
)
