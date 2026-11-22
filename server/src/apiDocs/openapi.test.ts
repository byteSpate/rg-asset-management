import request from "supertest"
import { describe, expect, it } from "vitest"

import app from "../app"
import { env } from "../config/env"
import { apiDocsEnabled, serversFor } from "./index"

async function spec() {
  const res = await request(app).get("/api/docs/openapi.json")
  expect(res.status).toBe(200)
  return res.body
}

describe("api docs", () => {
  it("builds a spec from the live routes", async () => {
    const s = await spec()
    expect(Object.keys(s.paths)).toEqual(expect.arrayContaining(["/api/auth/login", "/api/users", "/api/users/{id}", "/api/settings/{key}"]))
  })
  it("lists every operation exactly once", async () => {
    const s = await spec()
    const ids = Object.values(s.paths).flatMap((ops) => Object.values(ops as Record<string, { operationId: string }>).map((o) => o.operationId))
    expect(new Set(ids).size).toBe(ids.length)
  })
  it("documents POST /api/users's body from its zod schema", async () => {
    const s = await spec()
    const schema = s.paths["/api/users"].post.requestBody.content["application/json"].schema
    expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(["fullName", "email", "role", "departmentId"]))
    expect(schema.properties.role.enum).toContain("IT_MANAGER")
  })
  it("documents query parameters from validate({ query })", async () => {
    const s = await spec()
    const names = (s.paths["/api/users"].get.parameters ?? []).map((p: { name: string }) => p.name)
    expect(names).toEqual(expect.arrayContaining(["q", "departmentId", "role", "active"]))
  })
  it("carries x-permissions and bearer security on guarded routes", async () => {
    const s = await spec()
    const put = s.paths["/api/settings/{key}"].put
    expect(put["x-permissions"]).toEqual(["settings.manage"])
    expect(put.security).toEqual([{ bearerAuth: [] }])
    expect(put.responses["403"]).toBeDefined()
  })
  it("serves the Swagger page", async () => {
    const res = await request(app).get("/api/docs/")
    expect(res.status).toBe(200)
    expect(res.text).toContain("swagger")
  })
  it("is off in production unless API_DOCS=on", () => {
    const before = { node: env.NODE_ENV, docs: env.API_DOCS }
    Object.assign(env, { NODE_ENV: "production", API_DOCS: undefined })
    expect(apiDocsEnabled()).toBe(false)
    Object.assign(env, { API_DOCS: "on" })
    expect(apiDocsEnabled()).toBe(true)
    Object.assign(env, { NODE_ENV: before.node, API_DOCS: before.docs })
  })
  it("lists the server the page was opened from first", () => {
    expect(serversFor("http://localhost:4000")[0]!.url).toBe("http://localhost:4000")
    expect(serversFor("https://x.example")[0]).toEqual({ url: "https://x.example", description: "This server" })
  })
})
