import { beforeEach, describe, expect, it, vi } from "vitest"

const { db, sendMail } = vi.hoisted(() => ({
  db: { user: { findMany: vi.fn() } },
  sendMail: vi.fn(async () => ({ status: "SENT", dispatchId: "d" })),
}))
vi.mock("../config/prisma", () => ({ default: db }))
vi.mock("./mailer", () => ({ sendMail }))

import { emitNotification, sendNotificationEmails } from "./notify"

beforeEach(() => vi.clearAllMocks())

describe("emitNotification", () => {
  it("creates one row per (unique) user inside the transaction and returns the input", async () => {
    const tx = { notification: { createMany: vi.fn() } }
    const input = { userIds: ["a", "b", "a"], kind: "REQUISITION_WAITING", title: "REQ-2026-0001 is waiting for you", link: "/requisitions/1" }
    expect(await emitNotification(tx as never, input)).toBe(input)
    expect(tx.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ userId: "a", title: input.title, link: "/requisitions/1" }),
        expect.objectContaining({ userId: "b" }),
      ],
    })
  })
})

describe("sendNotificationEmails", () => {
  it("emails each active recipient once with the title and a link", async () => {
    db.user.findMany.mockResolvedValue([{ id: "a", email: "a@r.com", fullName: "A" }])
    await sendNotificationEmails({ userIds: ["a", "gone"], kind: "K", title: "Hello", link: "/x" })
    expect(db.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["a", "gone"] }, isActive: true } }))
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "a@r.com", kind: "NOTIFICATION", subject: "Hello", text: expect.stringContaining("/x") }))
  })
  it("resolves even when every send fails", async () => {
    db.user.findMany.mockResolvedValue([{ id: "a", email: "a@r.com", fullName: "A" }, { id: "b", email: "b@r.com", fullName: "B" }])
    sendMail.mockRejectedValue(new Error("down"))
    await expect(sendNotificationEmails({ userIds: ["a", "b"], kind: "K", title: "T" })).resolves.toBeUndefined()
  })
  it("does nothing for an empty recipient list", async () => {
    await sendNotificationEmails({ userIds: [], kind: "K", title: "T" })
    expect(db.user.findMany).not.toHaveBeenCalled()
  })
})
