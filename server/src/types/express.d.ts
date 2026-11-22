import type { Access } from "../core/permissions.service"
import type { AccessTokenPayload } from "../modules/auth/auth.types"

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload
      /** Set by requirePermission: live (≤30 s old) role, department and permissions. */
      access?: Access
    }
  }
}

export {}
