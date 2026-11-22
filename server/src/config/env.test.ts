import { describe, expect, it } from "vitest"

import { parseEnv } from "./env"

const base = { DATABASE_URL: "postgres://x", JWT_ACCESS_SECRET: "0123456789abcdef", JWT_REFRESH_SECRET: "0123456789abcdef" }

describe("env mail rules", () => {
  it("refuses MAIL_MODE=redirect without MAIL_REDIRECT_TO", () => {
    expect(() => parseEnv({ ...base, MAIL_MODE: "redirect", SMTP_HOST: "h", EMAIL_FROM: "a@b.co" })).toThrow(/MAIL_REDIRECT_TO/)
  })
  it("refuses MAIL_MODE=live without SMTP_HOST", () => {
    expect(() => parseEnv({ ...base, MAIL_MODE: "live" })).toThrow(/SMTP_HOST/)
  })
  it("accepts no MAIL_MODE at all (log)", () => {
    expect(parseEnv(base).MAIL_MODE).toBeUndefined()
  })
})
