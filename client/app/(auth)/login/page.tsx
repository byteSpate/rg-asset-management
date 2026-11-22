import type { Metadata } from "next"
import { cookies } from "next/headers"

import { AuthShell } from "../auth-shell"
import { LoginForm } from "./login-form"
import { LoginGate } from "./login-gate"

export const metadata: Metadata = {
  title: "Sign in | Rising Group Assets",
}

export default async function LoginPage() {
  const hasRefreshCookie = (await cookies()).has("refreshToken")
  return (
    <LoginGate hasRefreshCookie={hasRefreshCookie}>
      <AuthShell
        title="Welcome back"
        subtitle="Sign in with your work email."
        footer={<>Your System Administrator creates your account and emails you a temporary password.</>}
      >
        <LoginForm />
      </AuthShell>
    </LoginGate>
  )
}
