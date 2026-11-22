import assert from "node:assert/strict"
import test from "node:test"

import { NextRequest } from "next/server"

import { proxy } from "./proxy"

const req = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, "http://localhost:3000"), { headers: cookie ? { cookie } : {} })

test("redirects / to /login when there's no refresh cookie", () => {
  const res = proxy(req("/"))
  assert.equal(res.status, 307)
  assert.equal(new URL(res.headers.get("location")!).pathname, "/login")
})

test("remembers a deep page in ?next=", () => {
  const res = proxy(req("/admin/users?q=k"))
  const loc = new URL(res.headers.get("location")!)
  assert.equal(loc.pathname, "/login")
  assert.equal(loc.searchParams.get("next"), "/admin/users?q=k")
})

test("lets /login, /forgot-password and /reset-password through without a cookie", () => {
  for (const p of ["/login", "/forgot-password", "/reset-password?token=x"]) {
    assert.equal(proxy(req(p)).headers.get("location"), null, p)
  }
})

test("lets /api/* through untouched", () => {
  assert.equal(proxy(req("/api/auth/refresh")).headers.get("location"), null)
})

test("lets /admin/users through when the cookie is present", () => {
  assert.equal(proxy(req("/admin/users", "refreshToken=abc")).headers.get("location"), null)
})
