import { NextRequest, NextResponse } from "next/server"

import { loginPathFor } from "@/lib/auth/return-to"

/**
 * Sends anyone without a refresh cookie to /login. Presence only — the API
 * checks the cookie for real. The cookie is first-party because every /api
 * call goes through this app's own origin (next.config.ts rewrites).
 */
const PUBLIC = ["/login", "/forgot-password", "/reset-password"]

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (pathname.startsWith("/api") || PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next()
  }
  if (!request.cookies.has("refreshToken")) {
    return NextResponse.redirect(new URL(loginPathFor(pathname, search), request.url))
  }
  return NextResponse.next()
}

export const config = {
  // Everything except Next internals and static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|.*\\.(?:svg|png|jpg|jpeg|webp|ico|traineddata)$).*)"],
}
