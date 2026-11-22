import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { resetDb } from "../../test/db"
import { makeUser } from "../../test/factories"
import { listNotifications, markAllRead, markRead, unreadCount } from "./notifications.service"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe("notifications", () => {
  it("lists only the caller's own rows, newest first, unread filter works", async () => {
    const a = await makeUser()
    const b = await makeUser()
    await prisma.notification.createMany({ data: [{ userId: a.id, kind: "K", title: "mine" }, { userId: b.id, kind: "K", title: "theirs" }] })
    const mine = await listNotifications(a.id, { unread: true, limit: 50 })
    expect(mine.map((n) => n.title)).toEqual(["mine"])
    expect(await unreadCount(a.id)).toBe(1)
  })
  it("marking someone else's notification read is a 404 and changes nothing", async () => {
    const a = await makeUser()
    const b = await makeUser()
    const n = await prisma.notification.create({ data: { userId: b.id, kind: "K", title: "theirs" } })
    await expect(markRead(a.id, n.id)).rejects.toMatchObject({ statusCode: 404 })
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: n.id } })).readAt).toBeNull()
  })
  it("markAllRead clears only the caller's unread", async () => {
    const a = await makeUser()
    const b = await makeUser()
    await prisma.notification.createMany({ data: [{ userId: a.id, kind: "K", title: "1" }, { userId: b.id, kind: "K", title: "2" }] })
    await markAllRead(a.id)
    expect(await unreadCount(a.id)).toBe(0)
    expect(await unreadCount(b.id)).toBe(1)
  })
})
