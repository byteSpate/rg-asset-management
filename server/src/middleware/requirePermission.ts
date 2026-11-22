import type { NextFunction, Request, RequestHandler, Response } from "express"

import type { PermissionKey } from "../core/permissions"
import { getAccess } from "../core/permissions.service"
import { AppError } from "./errorHandler"

export type PermissionHandler = RequestHandler & { permissions: readonly PermissionKey[] }

/**
 * The second gate after requireAuth: is the account still active, and does it
 * hold ANY of `anyOf`? With no keys it only checks the account is active.
 * Sets `req.access`. Carries `.permissions` for the API docs.
 */
export function requirePermission(...anyOf: PermissionKey[]): PermissionHandler {
  const handler = (async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError(401, "Authentication required"))
    try {
      const access = await getAccess(req.user.sub)
      if (!access.isActive) return next(new AppError(401, "Account deactivated"))
      if (anyOf.length > 0 && !anyOf.some((k) => access.permissions.has(k))) {
        return next(new AppError(403, "You don't have access to this"))
      }
      req.access = access
      return next()
    } catch (err) {
      return next(err)
    }
  }) as PermissionHandler
  handler.permissions = anyOf
  return handler
}
