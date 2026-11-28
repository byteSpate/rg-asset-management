/**
 * Demo account switch: the address to put in the sign-in form after signing
 * out, kept in this tab only. Read it with peek, clear it once the form has
 * shown it. Storage can be blocked; then the form simply starts empty.
 */
const KEY = "rg-demo-switch-email"

export function rememberDemoEmail(email: string): void {
  try { sessionStorage.setItem(KEY, email) } catch { /* storage blocked: nothing to prefill */ }
}

export function peekDemoEmail(): string | null {
  try { return typeof window === "undefined" ? null : sessionStorage.getItem(KEY) } catch { return null }
}

export function clearDemoEmail(): void {
  try { sessionStorage.removeItem(KEY) } catch { /* nothing stored */ }
}
