import "dotenv/config"
import { z } from "zod"

/**
 * Every setting the server reads, parsed once at boot.
 *
 * Integrations (SMTP, Cloudinary, cron) are optional so a developer or CI run
 * boots without accounts; each degrades to a clear error at the point of use.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Runtime connection — the pooled (transaction pooler) URL on Vercel.
  DATABASE_URL: z.string().min(1),
  // Direct connection for migrations only. Never used by a running function.
  DIRECT_URL: z.string().optional(),
  PORT: z.coerce.number().default(4000),
  CLIENT_ORIGIN: z.string().default("http://localhost:3000"),
  // Optional comma-separated CORS allowlist. Defaults to [CLIENT_ORIGIN].
  CORS_ORIGINS: z.string().optional(),
  // Base for links in emails (login, reset). The browser-facing app address.
  APP_URL: z.string().default("http://localhost:3000"),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_EXPIRY: z.string().default("15m"),
  JWT_REFRESH_EXPIRY: z.string().default("7d"),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  // local: keep uploaded files on this machine's disk (development and demos). Refused in production.
  MEDIA_DRIVER: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["local"]).optional()),
  MEDIA_LOCAL_DIR: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  // log (default when unset): never opens SMTP. redirect: every email goes to
  // MAIL_REDIRECT_TO with "[to: …]" in the subject (staging/preview).
  // live: real recipients (production at go-live). D-24.
  MAIL_MODE: z.enum(["live", "redirect", "log"]).optional(),
  MAIL_REDIRECT_TO: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  // Swagger at /api/docs. Unset: on everywhere except production.
  API_DOCS: z.enum(["on", "off"]).optional(),
  // Local PDF rendering only; on Vercel the browser comes from @sparticuz/chromium.
  CHROME_EXECUTABLE_PATH: z.string().optional(),
})
  .refine((v) => !(v.MEDIA_DRIVER === "local" && v.NODE_ENV === "production"), {
    message: "MEDIA_DRIVER=local is for development and demos on one machine; production uses Cloudinary",
    path: ["MEDIA_DRIVER"],
  })
  // A From address is not optional once mail really leaves: a guessed domain
  // fails SPF and lands in spam. Caught at boot, not at the first send.
  .refine((v) => !v.SMTP_HOST || !!v.EMAIL_FROM, {
    message: "EMAIL_FROM is required when SMTP_HOST is set",
    path: ["EMAIL_FROM"],
  })
  // Review Focus 3: a preview deploy can never mail a real address by accident.
  .refine((v) => v.MAIL_MODE !== "redirect" || !!v.MAIL_REDIRECT_TO, {
    message: "MAIL_REDIRECT_TO is required when MAIL_MODE=redirect",
    path: ["MAIL_REDIRECT_TO"],
  })
  .refine((v) => (v.MAIL_MODE !== "live" && v.MAIL_MODE !== "redirect") || (!!v.SMTP_HOST && !!v.EMAIL_FROM), {
    message: "SMTP_HOST and EMAIL_FROM are required when MAIL_MODE is live or redirect",
    path: ["SMTP_HOST"],
  })

export type Env = z.infer<typeof envSchema>
export const parseEnv = (source: NodeJS.ProcessEnv): Env => envSchema.parse(source)
export const env = parseEnv(process.env)
