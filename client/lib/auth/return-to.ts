/**
 * Where to send someone after signing in, and how to remember where they were
 * going. One app shell for every role (the server enforces access), so any
 * safe same-site path is allowed.
 */
const AUTH_PAGES = ["/login", "/forgot-password", "/reset-password", "/change-password"]
// Control characters and backslashes can turn "/x" into a different host in some browsers.
const UNSAFE_CHARS = /[\u0000-\u001f\\]/

function pathOf(raw: string): string {
  return raw.split(/[?#]/)[0] ?? raw
}

/** A same-site path that isn't an auth page, or null. */
export function sanitizeNext(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/")) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return null
  }
  if (decoded.startsWith("//") || UNSAFE_CHARS.test(decoded)) return null
  const path = pathOf(raw)
  if (AUTH_PAGES.some((page) => path === page || path.startsWith(`${page}/`))) return null
  return raw
}

/** A temporary password is replaced first; the asked-for page rides along in ?next=. */
export function postLoginPath(user: { mustChangePassword: boolean }, next?: string | null): string {
  const asked = sanitizeNext(next)
  if (user.mustChangePassword) return asked ? `/change-password?next=${encodeURIComponent(asked)}` : "/change-password"
  return asked ?? "/"
}

/** The sign-in address that remembers where the person was going. */
export function loginPathFor(pathname: string, search = ""): string {
  const target = sanitizeNext(`${pathname}${search}`)
  return target && target !== "/" ? `/login?next=${encodeURIComponent(target)}` : "/login"
}

export function nextFromSearch(search: string): string | null {
  return sanitizeNext(new URLSearchParams(search).get("next"))
}

export type LoginScreen = "checking" | "form"

/**
 * What the sign-in page draws.
 *
 * A person who is already signed in must never see the form: the session check
 * takes a moment, and a form that shows first and then jumps away looks like
 * the app does not know who they are. So while that check runs, and while a
 * signed-in person is being sent on, the page shows a loading screen instead.
 *
 * `hasRefreshCookie` comes from the server. The cookie is httpOnly, so the
 * browser cannot read it, but the server can. Without it the check would hold
 * every first-time visitor behind a loading screen for a network round trip,
 * when there is nothing to check.
 */
export function loginScreen(input: {
  status: "loading" | "authenticated" | "unauthenticated"
  hasRefreshCookie: boolean
}): LoginScreen {
  if (input.status === "unauthenticated") return "form"
  if (input.status === "authenticated") return "checking"
  return input.hasRefreshCookie ? "checking" : "form"
}
