import type { PermissionKey } from "@/lib/permissions"

/** Hand-mirrored from the Prisma Role enum (server/prisma/schema.prisma). */
export type Role =
  | "EMPLOYEE" | "DEPT_REVIEWER" | "IT_MANAGER" | "IT_OFFICER" | "PROCUREMENT"
  | "STORE" | "QC" | "FINANCE" | "MANAGEMENT" | "SYS_ADMIN"

export const ROLES: Role[] = ["EMPLOYEE", "DEPT_REVIEWER", "IT_MANAGER", "IT_OFFICER", "PROCUREMENT", "STORE", "QC", "FINANCE", "MANAGEMENT", "SYS_ADMIN"]

export const ROLE_LABELS: Record<Role, string> = {
  EMPLOYEE: "Employee",
  DEPT_REVIEWER: "HR / Department user",
  IT_MANAGER: "IT Manager",
  IT_OFFICER: "IT Officer",
  PROCUREMENT: "Procurement Officer",
  STORE: "Store / Inventory Officer",
  QC: "QC/QA Officer",
  FINANCE: "Finance / Authorized user",
  MANAGEMENT: "Management",
  SYS_ADMIN: "System Administrator",
}

export interface PublicUser {
  id: string
  idCode: string
  fullName: string
  email: string
  role: Role
  departmentId: string
  departmentName: string
  isActive: boolean
  mustChangePassword: boolean
}

export interface LoginResponse {
  accessToken: string
  user: PublicUser
}

export interface MeResponse {
  user: PublicUser
  permissions: PermissionKey[]
}

export interface Department {
  id: string
  code: string
  name: string
  isActive: boolean
}

export interface UserAccount {
  id: string
  idCode: string
  fullName: string
  email: string
  phone: string | null
  designation: string | null
  role: Role
  departmentId: string
  department: { name: string; code: string }
  isActive: boolean
  deactivatedAt: string | null
  mustChangePassword: boolean
  inviteSentAt: string | null
  lastLoginAt: string | null
  createdAt: string
}

export interface UserDetail extends UserAccount {
  overrides: { key: PermissionKey; granted: boolean }[]
  effective: PermissionKey[]
}

export interface AppNotification {
  id: string
  kind: string
  title: string
  body: string | null
  link: string | null
  readAt: string | null
  createdAt: string
}

export interface WaitingItem {
  kind: string
  refNo: string
  title: string
  stageLabel: string
  since: string
  href: string
}

export interface SessionView {
  sessionId: string
  device: string
  ipAddress: string | null
  startedAt: string
  lastUsedAt: string
  current: boolean
}
