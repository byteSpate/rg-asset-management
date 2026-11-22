import { PrismaPg } from "@prisma/adapter-pg"
import { Pool } from "pg"

import { env } from "./env"
import { PrismaClient } from "../generated/prisma/client"

/**
 * One client per function instance. On Vercel, DATABASE_URL is the pooled
 * (transaction-pooler) URL, so a small per-instance pool is enough and keeps
 * many warm instances from exhausting Postgres connections.
 */
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 3,
  idleTimeoutMillis: 60_000,
  connectionTimeoutMillis: 10_000,
})

const adapter = new PrismaPg(pool, { disposeExternalPool: true })

/** A write here is a change + audit row + notifications; 2 s/5 s defaults are too tight remotely. */
const prisma = new PrismaClient({
  adapter,
  transactionOptions: { maxWait: 10_000, timeout: 15_000 },
})

export default prisma
