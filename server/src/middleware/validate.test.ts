import express from "express"
import request from "supertest"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { errorHandler } from "./errorHandler"
import { validate } from "./validate"

function appWith(handler: express.RequestHandler) {
  const app = express()
  app.use(express.json())
  app.post("/t/:id", handler, (req, res) => {
    res.json({ body: req.body, query: req.query, params: req.params })
  })
  app.use(errorHandler)
  return app
}

describe("validate", () => {
  it("replaces req.body with the parsed output (coercion applied)", async () => {
    const app = appWith(validate({ body: z.object({ n: z.coerce.number() }) }))
    const res = await request(app).post("/t/1").send({ n: "42" })
    expect(res.status).toBe(200)
    expect(res.body.body).toEqual({ n: 42 })
  })

  it("parses query and params too", async () => {
    const app = appWith(
      validate({ query: z.object({ q: z.string().trim() }), params: z.object({ id: z.coerce.number() }) })
    )
    const res = await request(app).post("/t/7?q=%20hi%20").send({})
    expect(res.body.query).toEqual({ q: "hi" })
    expect(res.body.params).toEqual({ id: 7 })
  })

  it("returns 400 with field issues for a bad body", async () => {
    const app = appWith(validate({ body: z.object({ email: z.email() }) }))
    const res = await request(app).post("/t/1").send({ email: "nope" })
    expect(res.status).toBe(400)
    expect(JSON.stringify(res.body)).toContain("email")
  })

  it("exposes .schemas on the handler for the API docs", () => {
    const body = z.object({ a: z.string() })
    expect(validate({ body }).schemas.body).toBe(body)
  })
})
