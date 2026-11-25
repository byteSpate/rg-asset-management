#!/usr/bin/env node
/**
 * Browser smoke test (P6): signs in as each demo role and opens every page in that role's menu.
 * Fails on a console error, a 5xx response, or a page showing "could not load".
 *
 *   CHROME_EXECUTABLE_PATH=/usr/bin/google-chrome SMOKE_URL=http://localhost:3100 SMOKE_PASSWORD=… node scripts/smoke.mjs
 *
 * Locally it signs in as the demo users (demo@<role>.com). On staging, set SMOKE_EMAILS to real
 * accounts that share one password (e.g. the rehearsal accounts, after their first sign-in).
 *
 * Uses puppeteer-core from server/ (no browser download). Run it against local or staging, never production
 * data you care about: it only reads, but it signs in as the demo users.
 */
import { createRequire } from "node:module"

const require = createRequire(new URL("../server/package.json", import.meta.url))
const puppeteer = require("puppeteer-core")

const BASE = process.env.SMOKE_URL ?? "http://localhost:3100"
const PASSWORD = process.env.SMOKE_PASSWORD
const CHROME = process.env.CHROME_EXECUTABLE_PATH
if (!PASSWORD || !CHROME) {
  console.error("Set SMOKE_PASSWORD and CHROME_EXECUTABLE_PATH.")
  process.exit(2)
}
const ROLES = ["employee", "reviewer", "hr", "itmanager", "itofficer", "procurement", "store", "qc", "management", "admin"]
const EMAILS = process.env.SMOKE_EMAILS ? process.env.SMOKE_EMAILS.split(",").map((e) => e.trim()).filter(Boolean) : ROLES.map((r) => `demo@${r}.com`)

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] })
const failures = []
try {
  for (const email of EMAILS) {
    const role = email
    const ctx = await browser.createBrowserContext()
    const page = await ctx.newPage()
    const problems = []
    // A 401 is expected once: the sign-in page asks "am I already signed in?" before anyone is.
    page.on("console", (m) => { if (m.type() === "error" && !/status of 401/.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`) })
    page.on("response", (r) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.url()}`) })
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle2" })
    await page.type('input[type="email"]', email)
    await page.type('input[type="password"]', PASSWORD)
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle2" }), page.keyboard.press("Enter")])
    const links = await page.$$eval("nav a[href^='/']", (as) => [...new Set(as.map((a) => a.getAttribute("href")))])
    // No menu means sign-in didn't land on the app (wrong password, forced password change): that's a failure.
    if (links.length === 0) problems.push(`no menu after sign-in (landed on ${page.url()})`)
    for (const href of links) {
      await page.goto(`${BASE}${href}`, { waitUntil: "networkidle2" })
      const text = await page.evaluate(() => document.body.innerText)
      if (/could not load/i.test(text)) problems.push(`${href}: shows "could not load"`)
      if (page.url().includes("/login")) problems.push(`${href}: sent back to sign-in`)
    }
    console.log(`${problems.length ? "FAIL" : "ok  "} ${role.padEnd(24)} ${links.length} pages`)
    for (const p of problems) { console.log(`     ${p}`); failures.push(`${role}: ${p}`) }
    await ctx.close()
  }
} finally {
  await browser.close()
}
process.exit(failures.length ? 1 : 0)
