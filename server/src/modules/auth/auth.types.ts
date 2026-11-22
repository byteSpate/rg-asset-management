import type { Role } from "../../generated/prisma/client"

/**
 * What the access token carries. `departmentId` rides along because the
 * department check routes requisitions by it; permissions do NOT — they are
 * looked up (and cached 30 s) so a revoke bites within half a minute instead
 * of at token expiry.
 */
export interface AccessTokenPayload {
  sub: string
  role: Role
  departmentId: string
  email: string
  mustChangePassword: boolean
}
