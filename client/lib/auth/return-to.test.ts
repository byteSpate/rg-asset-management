import assert from "node:assert/strict"
import test from "node:test"

import { loginPathFor, loginScreen, nextFromSearch, postLoginPath, sanitizeNext } from "./return-to"

const user = { mustChangePassword: false }
const fresh = { mustChangePassword: true }

test("postLoginPath goes home by default", () => {
  assert.equal(postLoginPath(user, null), "/")
})
test("postLoginPath returns the remembered page", () => {
  assert.equal(postLoginPath(user, "/admin/users"), "/admin/users")
})
test("postLoginPath sends a temporary password to /change-password, carrying next", () => {
  assert.equal(postLoginPath(fresh, null), "/change-password")
  assert.equal(postLoginPath(fresh, "/admin/users"), "/change-password?next=%2Fadmin%2Fusers")
})
test("postLoginPath ignores an unsafe next", () => {
  assert.equal(postLoginPath(user, "//evil.example"), "/")
  assert.equal(postLoginPath(user, "https://evil.example"), "/")
})

test("says nothing for a missing or empty value", () => {
  assert.equal(sanitizeNext(null), null)
  assert.equal(sanitizeNext(undefined), null)
  assert.equal(sanitizeNext(""), null)
})

test("the sign-in address stays plain when there is nothing worth remembering", () => {
  assert.equal(loginPathFor("/", ""), "/login")
  assert.equal(loginPathFor("/login", ""), "/login")
  assert.equal(loginPathFor("//evil.com", ""), "/login")
})

// ── loginScreen: the sign-in form never shows to a person who is signed in ───

test("shows a loading screen while a person with a refresh cookie is being checked", () => {
  assert.equal(loginScreen({ status: "loading", hasRefreshCookie: true }), "checking")
})

test("shows the form at once to a person with no refresh cookie", () => {
  assert.equal(loginScreen({ status: "loading", hasRefreshCookie: false }), "form")
})

test("keeps the loading screen while a signed-in person is sent on", () => {
  assert.equal(loginScreen({ status: "authenticated", hasRefreshCookie: true }), "checking")
  assert.equal(loginScreen({ status: "authenticated", hasRefreshCookie: false }), "checking")
})

test("shows the form once the session is known to be gone", () => {
  assert.equal(loginScreen({ status: "unauthenticated", hasRefreshCookie: true }), "form")
  assert.equal(loginScreen({ status: "unauthenticated", hasRefreshCookie: false }), "form")
})

test("nextFromSearch reads a safe ?next= and drops an unsafe one", () => {
  assert.equal(nextFromSearch("?next=%2Fadmin%2Fusers"), "/admin/users")
  assert.equal(nextFromSearch("?next=%2F%2Fevil.example"), null)
})
