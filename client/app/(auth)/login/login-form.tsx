"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { login } from "@/lib/api/auth"
import { ApiError } from "@/lib/api/client"
import { useSession } from "@/lib/auth/session-context"
import { nextFromSearch, postLoginPath } from "@/lib/auth/return-to"
import { RiLockLine, RiMailLine } from "@remixicon/react"

import { clearDemoEmail, peekDemoEmail } from "@/lib/demo-switch"
import { DEMO_ACCOUNTS, DEMO_MODE, DEMO_PASSWORD } from "@/lib/guide"
import { cn } from "@/lib/utils"
import { Heading } from "@/components/ds/heading"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { AUTH_INPUT, AUTH_INPUT_WITH_ICON, AuthError, AuthField, AuthSubmit } from "../auth-form-ui"

export function LoginForm() {
  const router = useRouter()
  const { setSession } = useSession()
  // Demo account switch: the address chosen on the previous page.
  const [email, setEmail] = useState(() => (DEMO_MODE ? (peekDemoEmail() ?? "") : ""))
  const [password, setPassword] = useState(() => (DEMO_MODE && peekDemoEmail() ? DEMO_PASSWORD : ""))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  /** With the demo password known, both fields are filled and Sign in is next; otherwise the password is. */
  function focusNext() {
    if (DEMO_PASSWORD) formRef.current?.querySelector<HTMLButtonElement>('button[type="submit"]')?.focus()
    else passwordRef.current?.focus()
  }

  useEffect(() => {
    if (!DEMO_MODE || !peekDemoEmail()) return
    clearDemoEmail()
    focusNext()
  }, [])

  function pickDemo(e: string) {
    setEmail(e)
    if (DEMO_PASSWORD) setPassword(DEMO_PASSWORD)
    setError(null)
    focusNext()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const { accessToken, user } = await login(email, password)
      setSession(accessToken, user)
      // The page they first asked for, if their role may open it; otherwise
      // their own dashboard. A temporary password is replaced first, and the
      // remembered page is carried through that screen.
      router.push(postLoginPath(user, nextFromSearch(window.location.search)))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="grid gap-4">
      <AuthField label="Work email" htmlFor="admin-email" icon={RiMailLine}>
        <Input
          id="admin-email"
          type="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          className={cn(AUTH_INPUT, AUTH_INPUT_WITH_ICON)}
        />
      </AuthField>

      <AuthField label="Password" htmlFor="admin-password" icon={RiLockLine}>
        <PasswordInput
          ref={passwordRef}
          id="admin-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
          className={cn(AUTH_INPUT, AUTH_INPUT_WITH_ICON)}
        />
      </AuthField>

      {error ? <AuthError>{error}</AuthError> : null}

      <AuthSubmit submitting={submitting} label="Sign in" pendingLabel="Signing in…" />

      {DEMO_MODE && (
        <section aria-labelledby="demo-accounts" className="mt-2 rounded-xl border border-line bg-surface-subtle p-3">
          <Heading level="card" as="h2" id="demo-accounts">Demo accounts</Heading>
          <p className="mt-0.5 text-xs text-ink-muted">One person per role. {DEMO_PASSWORD ? "Pick one, then press Sign in." : "Pick one to fill in the email; they all share the demo password you were given."}</p>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((a) => (
              <li key={a.email}>
                <button
                  type="button"
                  onClick={() => pickDemo(a.email)}
                  aria-pressed={email === a.email}
                  className={cn(
                    "flex w-full min-h-11 flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors sm:min-h-0",
                    email === a.email ? "border-brand bg-brand-tint" : "border-transparent hover:border-line hover:bg-surface",
                  )}
                >
                  <span className="text-sm font-medium text-ink">{a.label}</span>
                  <span className="text-xs text-ink-muted">{a.email}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

    </form>
  )
}
