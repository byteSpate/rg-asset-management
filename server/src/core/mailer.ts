import nodemailer, { type Transporter } from "nodemailer"

import { env } from "../config/env"
import prisma from "../config/prisma"

/**
 * The one place mail leaves the server. Every call writes an EmailDispatch
 * row whatever the mode, with `to` = the intended recipient (HRMS rule).
 *
 * Sends are synchronous inside the request, after the caller's transaction
 * commits (D-31). A failure is recorded and returned, never thrown, so an
 * SMTP outage can't fail or roll back the action that triggered the email.
 */
export type DispatchKind = "CREDENTIALS" | "PASSWORD_RESET" | "PASSWORD_CHANGED" | "NOTIFICATION" | "PO"

export interface MailAttachment {
  filename: string
  content: Buffer
  contentType?: string
}

export interface Dispatch {
  to: string
  kind: DispatchKind
  subject: string
  text: string
  html: string
  entity?: string
  entityId?: string
  attachments?: MailAttachment[]
  /** Copies (the PO email CCs Procurement, D-24). Dropped in redirect mode and named in the subject instead. */
  cc?: string[]
}

export interface SendResult {
  status: "SENT" | "LOGGED" | "FAILED"
  dispatchId: string
}

type Mode = "live" | "redirect" | "log"
const mode = (): Mode => env.MAIL_MODE ?? "log"

/**
 * No connection pool: a Vercel function can freeze between requests, and a
 * pooled socket left open across a freeze is a stale connection on thaw.
 */
let transporter: Transporter | null = null
function getTransporter(): Transporter {
  if (!transporter) {
    const secure = env.SMTP_PORT === 465
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      secure,
      requireTLS: !secure,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  }
  return transporter
}

export function __resetTransportForTests(): void {
  transporter = null
}

export function mailModeDescription(): string {
  const m = mode()
  if (m === "log") return "email: log only (MAIL_MODE unset or log) — nothing is sent"
  if (m === "redirect") return `email: REDIRECT — everything goes to ${env.MAIL_REDIRECT_TO}`
  return `email: live via ${env.SMTP_HOST} as ${env.EMAIL_FROM}`
}

export async function sendMail(d: Dispatch): Promise<SendResult> {
  const m = mode()
  const redirectedTo = m === "redirect" ? env.MAIL_REDIRECT_TO! : null
  const row = await prisma.emailDispatch.create({
    data: {
      to: d.to,
      kind: d.kind,
      subject: d.subject,
      status: m === "log" ? "LOGGED" : "PENDING",
      redirectedTo,
      entity: d.entity ?? null,
      entityId: d.entityId ?? null,
    },
  })
  if (m === "log") {
    console.log(`[mail:log] ${d.kind} → ${d.to} | ${d.subject}`)
    return { status: "LOGGED", dispatchId: row.id }
  }
  try {
    await getTransporter().sendMail({
      from: env.EMAIL_FROM,
      to: redirectedTo ?? d.to,
      ...(redirectedTo || !d.cc?.length ? {} : { cc: d.cc }),
      subject: redirectedTo ? `[to: ${d.to}]${d.cc?.length ? ` [cc: ${d.cc.join(", ")}]` : ""} ${d.subject}` : d.subject,
      text: d.text,
      html: d.html,
      attachments: d.attachments,
    })
    await prisma.emailDispatch.update({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date() } })
    return { status: "SENT", dispatchId: row.id }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[mail] ${d.kind} to ${d.to} failed: ${message}`)
    await prisma.emailDispatch.update({ where: { id: row.id }, data: { status: "FAILED", error: message } })
    return { status: "FAILED", dispatchId: row.id }
  }
}
