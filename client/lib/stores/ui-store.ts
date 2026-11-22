import { createStore, useStore } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"

/**
 * UI state only (D-32). API data lives in TanStack Query, never here.
 * Only `sidebarCollapsed` is persisted; storage failures (private mode,
 * blocked site data) are swallowed so the app always works.
 */
export interface UiState {
  sidebarCollapsed: boolean
  commandOpen: boolean
  setSidebarCollapsed: (v: boolean) => void
  setCommandOpen: (v: boolean) => void
  toggleCommand: () => void
}

export function createSafeStorage(get: () => Pick<Storage, "getItem" | "setItem" | "removeItem">): StateStorage {
  const attempt = <T,>(fn: (s: Pick<Storage, "getItem" | "setItem" | "removeItem">) => T, fallback: T): T => {
    try {
      return fn(get())
    } catch {
      return fallback
    }
  }
  return {
    getItem: (k) => attempt((s) => s.getItem(k), null),
    setItem: (k, v) => attempt((s) => s.setItem(k, v), undefined),
    removeItem: (k) => attempt((s) => s.removeItem(k), undefined),
  }
}

export const browserStorage = createSafeStorage(() => window.localStorage)

export function createUiStore(storage: StateStorage = browserStorage) {
  return createStore<UiState>()(
    persist(
      (set) => ({
        sidebarCollapsed: false,
        commandOpen: false,
        setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
        setCommandOpen: (commandOpen) => set({ commandOpen }),
        toggleCommand: () => set((s) => ({ commandOpen: !s.commandOpen })),
      }),
      { name: "rg-ui", storage: createJSONStorage(() => storage), partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }) }
    )
  )
}

const uiStore = typeof window === "undefined" ? null : createUiStore()

export function useUiStore<T>(selector: (s: UiState) => T): T {
  return useStore(uiStore ?? fallbackStore, selector)
}

// Server render: a non-persisted store so hooks have something to read.
const fallbackStore = createUiStore(createSafeStorage(() => { throw new Error("no storage on the server") }))
