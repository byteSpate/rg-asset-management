import assert from "node:assert/strict"
import test from "node:test"

import { createSafeStorage, createUiStore } from "./ui-store"

function memoryStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
}

test("persists sidebarCollapsed but not commandOpen", () => {
  const mem = memoryStorage()
  const store = createUiStore(createSafeStorage(() => mem))
  store.getState().setSidebarCollapsed(true)
  store.getState().setCommandOpen(true)
  const saved = JSON.parse(mem.m.get("rg-ui")!)
  assert.equal(saved.state.sidebarCollapsed, true)
  assert.equal("commandOpen" in saved.state, false)
})

test("survives localStorage throwing (private mode)", () => {
  const throwing = { getItem: () => { throw new Error("denied") }, setItem: () => { throw new Error("denied") }, removeItem: () => { throw new Error("denied") } }
  const store = createUiStore(createSafeStorage(() => throwing))
  store.getState().setSidebarCollapsed(true)
  assert.equal(store.getState().sidebarCollapsed, true)
})

test("survives localStorage being unavailable entirely", () => {
  const store = createUiStore(createSafeStorage(() => { throw new Error("no window") }))
  store.getState().setCommandOpen(true)
  assert.equal(store.getState().commandOpen, true)
})
