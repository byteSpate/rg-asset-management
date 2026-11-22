import express from "express"
import request from "supertest"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../config/prisma"
import { resetDb } from "../test/db"
import { PostgresRateStore, createLoginLimiter } from "./rateLimit"

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

function app() {
  const a = express()
  a.use(express.json())
  a.post("/login", createLoginLimiter(), (_req, res) => res.status(401).json({ error: "no" }))
  return a
}

describe("login rate limit (Postgres store)", () => {
  it("allows 10 attempts per email and ip, then answers 429", async () => {
    const a = app()
    for (let i = 0; i < 10; i++) {
      expect((await request(a).post("/login").send({ email: "k@r.com" })).status).toBe(401)
    }
    const res = await request(a).post("/login").send({ email: "K@R.com " })
    expect(res.status).toBe(429)
    expect(res.body.error).toBe("Too many attempts. Try again in a few minutes.")
  })
  it("counts a different email from the same ip separately", async () => {
    const a = app()
    for (let i = 0; i < 10; i++) await request(a).post("/login").send({ email: "k@r.com" })
    expect((await request(a).post("/login").send({ email: "other@r.com" })).status).toBe(401)
  })
  it("loses no counts when increments run in parallel", async () => {
    const store = new PostgresRateStore(15 * 60_000)
    await Promise.all(Array.from({ length: 8 }, () => store.increment("k")))
    const row = await prisma.rateLimitBucket.findUnique({ where: { key: "k" } })
    expect(row?.count).toBe(8)
  })
  it("restarts the count when the window is older than 15 minutes", async () => {
    await prisma.rateLimitBucket.create({ data: { key: "k", windowStart: new Date(Date.now() - 16 * 60_000), count: 50 } })
    const store = new PostgresRateStore(15 * 60_000)
    expect((await store.increment("k")).totalHits).toBe(1)
  })
})
