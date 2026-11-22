/**
 * Placeholder until Task 7 lands the real mailer (MAIL_MODE live|redirect|log,
 * EmailDispatch rows). Same signature, so callers don't change. Logs only.
 */
export type DispatchKind = "CREDENTIALS" | "PASSWORD_RESET" | "PASSWORD_CHANGED" | "NOTIFICATION"

export interface Dispatch {
  to: string
  kind: DispatchKind
  subject: string
  text: string
  html: string
  entity?: string
  entityId?: string
}

export async function sendMail(d: Dispatch): Promise<{ status: "SENT" | "LOGGED" | "FAILED"; dispatchId: string }> {
  console.log(`[mail:log] ${d.kind} → ${d.to}: ${d.subject}`)
  return { status: "LOGGED", dispatchId: "" }
}
