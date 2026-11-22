import type { Request } from "express"
import rateLimit, { type IncrementResponse, type Options, type Store } from "express-rate-limit"

import prisma from "../config/prisma"

const WINDOW_MS = 15 * 60_000

/**
 * express-rate-limit store on Postgres (D-31: no Redis). One atomic upsert per
 * hit, so parallel requests on different Vercel instances never lose a count,
 * and a window older than WINDOW_MS restarts at 1.
 */
export class PostgresRateStore implements Store {
  constructor(private windowMs: number = WINDOW_MS) {}

  init(options: Options): void {
    this.windowMs = options.windowMs
  }

  async increment(key: string): Promise<IncrementResponse> {
    const seconds = Math.ceil(this.windowMs / 1000)
    const rows = await prisma.$queryRaw<{ count: number; windowStart: Date }[]>`
      INSERT INTO "RateLimitBucket" ("key", "windowStart", "count") VALUES (${key}, now(), 1)
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimitBucket"."windowStart" < now() - make_interval(secs => ${seconds}) THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
        "windowStart" = CASE WHEN "RateLimitBucket"."windowStart" < now() - make_interval(secs => ${seconds}) THEN now() ELSE "RateLimitBucket"."windowStart" END
      RETURNING "count", "windowStart"`
    const row = rows[0]!
    return { totalHits: Number(row.count), resetTime: new Date(row.windowStart.getTime() + this.windowMs) }
  }

  async decrement(key: string): Promise<void> {
    await prisma.$executeRaw`UPDATE "RateLimitBucket" SET "count" = GREATEST("count" - 1, 0) WHERE "key" = ${key}`
  }

  async resetKey(key: string): Promise<void> {
    await prisma.rateLimitBucket.deleteMany({ where: { key } })
  }
}

function loginKey(req: Request): string {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : ""
  return `login:${req.ip ?? "?"}:${email}`
}

/** 10 sign-in attempts per 15 minutes per IP + email. */
export function createLoginLimiter() {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: loginKey,
    store: new PostgresRateStore(WINDOW_MS),
    handler: (_req, res) => {
      res.status(429).json({ error: "Too many attempts. Try again in a few minutes." })
    },
    // The key is IP + email, not IP alone; express-rate-limit's IPv6 key check doesn't apply.
    validate: { keyGeneratorIpFallback: false },
  })
}

export const loginLimiter = createLoginLimiter()
