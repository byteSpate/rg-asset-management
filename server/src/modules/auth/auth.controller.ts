import type { CookieOptions, NextFunction, Request, Response } from "express"

import { env } from "../../config/env"
import * as authService from "./auth.service"
import { listSessions, revokeSession } from "./auth.sessions"
import { refreshLifetimeMs } from "./auth.utils"

export const REFRESH_COOKIE = "refreshToken"

/**
 * Path "/" (not /api/auth): the client's proxy.ts checks this cookie on every
 * page request to decide whether to send someone to /login. SameSite=Lax and
 * first-party, because the browser only ever talks to the client's own origin.
 */
function cookieOptions(): CookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: env.NODE_ENV === "production", path: "/" }
}

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions(), maxAge: refreshLifetimeMs() })
}

function context(req: Request): authService.SessionContext {
  const ua = req.headers["user-agent"]
  return { userAgent: typeof ua === "string" ? ua.slice(0, 400) : null, ipAddress: req.ip ?? null }
}

type H = (req: Request, res: Response, next: NextFunction) => Promise<void>
const handle = (fn: (req: Request, res: Response) => Promise<void>): H => async (req, res, next) => {
  try {
    await fn(req, res)
  } catch (err) {
    next(err)
  }
}

export const login = handle(async (req, res) => {
  const s = await authService.login(req.body.email, req.body.password, context(req))
  setRefreshCookie(res, s.refreshToken)
  res.json({ accessToken: s.accessToken, user: s.user })
})

export const refresh = handle(async (req, res) => {
  const raw = req.cookies?.[REFRESH_COOKIE]
  if (!raw) {
    res.status(401).json({ error: "Not signed in" })
    return
  }
  const s = await authService.refresh(raw, context(req))
  setRefreshCookie(res, s.refreshToken)
  res.json({ accessToken: s.accessToken, user: s.user })
})

export const logout = handle(async (req, res) => {
  const raw = req.cookies?.[REFRESH_COOKIE]
  if (raw) await authService.logout(raw)
  res.clearCookie(REFRESH_COOKIE, cookieOptions())
  res.status(204).end()
})

export const forgotPassword = handle(async (req, res) => {
  await authService.requestPasswordReset(req.body.email)
  res.status(204).end()
})

export const resetPassword = handle(async (req, res) => {
  await authService.resetPassword(req.body.token, req.body.newPassword)
  res.status(204).end()
})

export const changePassword = handle(async (req, res) => {
  const s = await authService.changePassword(req.user!.sub, req.body.currentPassword, req.body.newPassword, context(req))
  setRefreshCookie(res, s.refreshToken)
  res.json({ accessToken: s.accessToken, user: s.user })
})

export const me = handle(async (req, res) => {
  const user = await authService.getMe(req.user!.sub)
  res.json({ user, permissions: [...req.access!.permissions].sort() })
})

export const sessions = handle(async (req, res) => {
  res.json({ sessions: await listSessions(req.user!.sub, req.cookies?.[REFRESH_COOKIE]) })
})

export const endSession = handle(async (req, res) => {
  await revokeSession(req.user!.sub, String(req.params.sessionId), req.cookies?.[REFRESH_COOKIE])
  res.status(204).end()
})
