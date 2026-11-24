import { beforeEach, describe, expect, it, vi } from "vitest"

const { db, transport } = vi.hoisted(() => ({
  db: { emailDispatch: { create: vi.fn(async () => ({ id: "disp1" })), update: vi.fn(async () => ({})) } },
  transport: { sendMail: vi.fn(async () => ({})) },
}))
vi.mock("../config/prisma", () => ({ default: db }))
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn(() => transport) } }))

import { env } from "../config/env"
import { __resetTransportForTests, sendMail } from "./mailer"

const base = { to: "vendor@real.com", subject: "PO", kind: "NOTIFICATION" as const, text: "t", html: "<p>t</p>" }

beforeEach(() => {
  vi.clearAllMocks()
  __resetTransportForTests()
  Object.assign(env, { MAIL_MODE: undefined, MAIL_REDIRECT_TO: undefined, SMTP_HOST: "smtp.test", SMTP_PORT: 587, EMAIL_FROM: "assets@rising.test" })
})

describe("sendMail", () => {
  it("redirect mode sends to MAIL_REDIRECT_TO and tags the subject, but logs the real recipient", async () => {
    Object.assign(env, { MAIL_MODE: "redirect", MAIL_REDIRECT_TO: "qa@bytespate.test" })
    const r = await sendMail(base)
    expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "qa@bytespate.test", subject: "[to: vendor@real.com] PO" }))
    expect(db.emailDispatch.create).toHaveBeenCalledWith({ data: expect.objectContaining({ to: "vendor@real.com", redirectedTo: "qa@bytespate.test" }) })
    expect(r.status).toBe("SENT")
  })
  it("live mode sends to the real recipient", async () => {
    Object.assign(env, { MAIL_MODE: "live" })
    await sendMail(base)
    expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "vendor@real.com", subject: "PO", from: "assets@rising.test" }))
  })
  it("unset MAIL_MODE never opens SMTP and records LOGGED", async () => {
    const r = await sendMail(base)
    expect(transport.sendMail).not.toHaveBeenCalled()
    expect(r).toEqual({ status: "LOGGED", dispatchId: "disp1" })
    expect(db.emailDispatch.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: "LOGGED" }) })
  })
  it("a failed send is recorded and returned, never thrown", async () => {
    Object.assign(env, { MAIL_MODE: "live" })
    transport.sendMail.mockRejectedValueOnce(new Error("SMTP down"))
    const r = await sendMail(base)
    expect(r.status).toBe("FAILED")
    expect(db.emailDispatch.update).toHaveBeenCalledWith({ where: { id: "disp1" }, data: { status: "FAILED", error: "SMTP down" } })
  })
  it("live mode passes CC to the transport (PO email copies Procurement)", async () => {
    Object.assign(env, { MAIL_MODE: "live" })
    await sendMail({ ...base, kind: "PO", cc: ["proc@rising.test"] })
    expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "vendor@real.com", cc: ["proc@rising.test"] }))
  })
  it("redirect mode drops CC and names it in the subject", async () => {
    Object.assign(env, { MAIL_MODE: "redirect", MAIL_REDIRECT_TO: "qa@bytespate.test" })
    await sendMail({ ...base, kind: "PO", cc: ["proc@rising.test"] })
    const call = (transport.sendMail.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(call.cc).toBeUndefined()
    expect(call.subject).toBe("[to: vendor@real.com] [cc: proc@rising.test] PO")
  })
  it("passes attachments through (the PO PDF later)", async () => {
    Object.assign(env, { MAIL_MODE: "live" })
    await sendMail({ ...base, attachments: [{ filename: "PO.pdf", content: Buffer.from("x"), contentType: "application/pdf" }] })
    expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({ attachments: [expect.objectContaining({ filename: "PO.pdf" })] }))
  })
})
