import prisma from "../../config/prisma"
import { AppError } from "../../middleware/errorHandler"

export function listNotifications(userId: string, opts: { unread: boolean; limit: number }) {
  return prisma.notification.findMany({
    where: { userId, ...(opts.unread ? { readAt: null } : {}) },
    orderBy: { createdAt: "desc" },
    take: Math.min(opts.limit, 200),
  })
}

export function unreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } })
}

/** Someone else's id answers 404, not 403: it doesn't confirm the id exists. */
export async function markRead(userId: string, id: string): Promise<void> {
  const r = await prisma.notification.updateMany({ where: { id, userId }, data: { readAt: new Date() } })
  if (r.count === 0) throw new AppError(404, "Notification not found")
}

export async function markAllRead(userId: string): Promise<void> {
  await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } })
}
