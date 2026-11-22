import { env } from "../config/env"
import prisma from "../config/prisma"
import type { Prisma } from "../generated/prisma/client"
import { sendMail } from "./mailer"

export interface NotificationInput {
  userIds: string[]
  kind: string
  title: string
  body?: string
  link?: string
  entity?: string
  entityId?: string
}

/**
 * In-app notification rows, written inside the caller's transaction so a
 * rolled-back change never notifies anyone. Returns the input so the caller
 * can email it AFTER commit:
 *
 *   const note = await prisma.$transaction(async (tx) => { …; return emitNotification(tx, {...}) })
 *   await sendNotificationEmails(note)
 */
export async function emitNotification(tx: Pick<Prisma.TransactionClient, "notification">, input: NotificationInput): Promise<NotificationInput> {
  const userIds = [...new Set(input.userIds)]
  if (userIds.length > 0) {
    await tx.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        kind: input.kind,
        title: input.title,
        body: input.body ?? null,
        link: input.link ?? null,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
      })),
    })
  }
  return input
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

/** Emails active recipients; titles and links only — never prices. Never throws. */
export async function sendNotificationEmails(input: NotificationInput): Promise<void> {
  const ids = [...new Set(input.userIds)]
  if (ids.length === 0) return
  try {
    const users = await prisma.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, email: true, fullName: true } })
    const url = input.link ? `${env.APP_URL}${input.link}` : env.APP_URL
    await Promise.allSettled(
      users.map((u) =>
        sendMail({
          to: u.email,
          kind: "NOTIFICATION",
          subject: input.title,
          text: `${input.title}\n${input.body ? `\n${input.body}\n` : ""}\nOpen: ${url}`,
          html: `<p><b>${escapeHtml(input.title)}</b></p>${input.body ? `<p>${escapeHtml(input.body)}</p>` : ""}<p><a href="${url}">Open in Rising Group Assets</a></p>`,
          entity: input.entity,
          entityId: input.entityId,
        })
      )
    )
  } catch (err) {
    console.error("[notify] email fan-out failed", err)
  }
}
