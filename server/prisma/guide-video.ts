/**
 * Guide video, step 1 of 3: captures the screens for the narrated walkthrough.
 * Follows ONE laptop requisition from request to handover, signing in as each demo role and doing each step
 * for real (the form through the browser, later steps through the services), screenshotting the screen each
 * person sees with the key control outlined. Writes <out>/scenes.json and one PNG per scene.
 *
 *   cd server && DATABASE_URL=…/assets_test GUIDE_OUT=../docs/training/video-build npx tsx prisma/guide-video.ts
 *
 * Needs the local app on :3100 (web) and :4100 (api), the demo seed with DEMO_PASSWORD=demo1234, and
 * CHROME_EXECUTABLE_PATH. Refuses unless the database name ends in "_test" or "_local".
 * Steps 2 and 3 (frames, voice, video) are scripts/guide-video/build.py.
 */
/// <reference lib="dom" />
import "dotenv/config"

import fs from "node:fs"
import path from "node:path"

import puppeteer, { type Browser, type Page } from "puppeteer-core"

import prisma from "../src/config/prisma"
import { acknowledge, handover } from "../src/modules/assignments/assignment.service"
import { decidePo, submitPo } from "../src/modules/purchaseOrders/po.service"
import { inspect } from "../src/modules/qc/qc.service"
import { addQuotation, decideQuotation, selectQuotation, submitSelection } from "../src/modules/quotations/quotation.service"
import { receive } from "../src/modules/receiving/receiving.service"
import { deptDecide, itDecide } from "../src/modules/requisitions/requisition.service"

const BASE = process.env.GUIDE_URL ?? "http://localhost:3100"
const PASSWORD = process.env.DEMO_PASSWORD ?? "demo1234"
const OUT = path.resolve(process.env.GUIDE_OUT ?? "../docs/training/video-build")

interface Scene { id: string; shot: string; role: string; person: string; title: string; narration: string[] }
const scenes: Scene[] = []
const pages = new Map<string, Page>()
let browser: Browser

async function as(role: string): Promise<Page> {
  const have = pages.get(role)
  if (have) return have
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1.25 })
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2" })
  await page.type('input[type="email"]', `demo@${role}.com`)
  await page.type('input[type="password"]', PASSWORD)
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle2" }), page.keyboard.press("Enter")])
  if (page.url().includes("/login")) throw new Error(`sign-in failed for ${role}`)
  pages.set(role, page)
  return page
}

async function open(page: Page, url: string): Promise<void> {
  await page.goto(`${BASE}${url}`, { waitUntil: "networkidle2" })
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" })
  await page.evaluate(() => document.querySelectorAll("input, textarea").forEach((e) => ((e as HTMLInputElement).spellcheck = false)))
  await new Promise((r) => setTimeout(r, 600))
}

/** Outlines the first visible button/link/heading whose text matches, and scrolls it into view. */
async function mark(page: Page, texts: string[]): Promise<void> {
  const found = await page.evaluate((wanted: string[]) => {
    document.querySelectorAll("[data-guide-mark]").forEach((e) => { (e as HTMLElement).style.outline = ""; e.removeAttribute("data-guide-mark") })
    const els = [...document.querySelectorAll<HTMLElement>("button, a, [role=tab], [role=radio], label, h1, h2, h3, th, span")]
    const hits: string[] = []
    for (const t of wanted) {
      const visible = els.filter((e) => e.offsetParent !== null)
      const el = visible.find((e) => e.tagName === "BUTTON" && e.innerText.trim().replace(/\s+/g, " ") === t) ?? visible.find((e) => e.innerText.trim().replace(/\s+/g, " ") === t) ?? visible.find((e) => e.innerText.trim().replace(/\s+/g, " ").startsWith(t))
      if (!el) continue
      el.setAttribute("data-guide-mark", "")
      el.style.outline = "4px solid #fcb813"
      el.style.outlineOffset = "3px"
      el.style.borderRadius = "8px"
      hits.push(t)
    }
    const first = document.querySelector("[data-guide-mark]")
    if (first) first.scrollIntoView({ block: "center" })
    return hits
  }, texts)
  const missing = texts.filter((t) => !found.includes(t))
  if (missing.length) console.warn(`  (no highlight for: ${missing.join(", ")})`)
  await new Promise((r) => setTimeout(r, 300))
}

async function shot(page: Page, s: Omit<Scene, "shot">): Promise<void> {
  const file = `${String(scenes.length + 1).padStart(2, "0")}-${s.id}.png`
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.screenshot({ path: path.join(OUT, file) })
  scenes.push({ ...s, shot: file })
  console.log(`ok ${file}`)
}

export async function main(): Promise<void> {
  const db = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1)
  if (!/_(test|local)$/.test(db)) throw new Error(`Refusing to run against "${db}". Use a *_test or *_local database.`)
  const chrome = process.env.CHROME_EXECUTABLE_PATH
  if (!chrome) throw new Error("Set CHROME_EXECUTABLE_PATH.")
  fs.mkdirSync(OUT, { recursive: true })
  const u = (e: string) => prisma.user.findUniqueOrThrow({ where: { email: `demo@${e}.com` } })
  const [rev, itm, proc, store, qc, ito] = await Promise.all(["reviewer", "itmanager", "procurement", "store", "qc", "itofficer"].map(u))
  const laptop = await prisma.assetCategory.findFirstOrThrow({ where: { code: "LAPTOP" } })

  const employee = await u("employee")
  for (const a of await prisma.assetAssignment.findMany({ where: { userId: employee.id, acknowledgedAt: null, returnedAt: null } })) await acknowledge(a.id, employee.id)

  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--lang=en-GB"] })
  try {
    // 1. Sign-in
    const intro = await browser.newPage()
    await intro.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1.25 })
    await open(intro, "/login")
    await shot(intro, { id: "welcome", role: "Everyone", person: "", title: "Rising Group Assets", narration: [
      "Welcome to Rising Group Assets.",
      "In the next few minutes, we'll follow one laptop request, from the moment an employee asks for it, to the moment it's in her hands.",
      "Each step is done by a different person, and the app shows each person only what they need.",
      "This is the purchase path. When an item is already in the store, the same request simply skips the buying steps.",
    ] })

    // 2. Employee home
    const emp = await as("employee")
    await open(emp, "/")
    await mark(emp, ["Requisitions"])
    await shot(emp, { id: "employee-home", role: "Employee", person: "Nusrat Jahan", title: "Home: what's waiting for you", narration: [
      "Nusrat Jahan works in Sales.",
      "When she signs in, Home shows everything that's waiting for her, and the bell shows her notifications.",
      "To ask for something, she opens Requisitions, and presses New requisition.",
    ] })

    // 3. The form, filled in through the browser, then submitted for real
    await open(emp, "/requisitions/new")
    await emp.select("select", laptop.id)
    const qty = await emp.$("input[inputmode=numeric]")
    await qty!.click({ count: 3 })
    await qty!.type("1")
    const areas = await emp.$$("textarea")
    await areas[0]!.type("Laptop, 16 GB memory, 512 GB SSD, 14 inch screen")
    await areas[1]!.type("My current laptop is five years old and no longer runs the sales app.")
    await mark(emp, ["Submit requisition"])
    await shot(emp, { id: "new-requisition", role: "Employee", person: "Nusrat Jahan", title: "Write the requisition", narration: [
      "She picks the item, the quantity, and writes what she needs, and why.",
      "She sets the urgency, and the date she needs it by.",
      "She can save a draft to finish later, or submit it straight away.",
    ] })
    await Promise.all([emp.waitForNavigation({ waitUntil: "networkidle2" }), emp.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim().startsWith("Submit requisition"))
      b!.click()
    })])
    const reqId = emp.url().split("/requisitions/")[1]!.split(/[?#/]/)[0]!
    const req = await prisma.requisition.findUniqueOrThrow({ where: { id: reqId } })
    const serial = `5CG44${(req.refNo ?? "").replace(/\D/g, "").slice(-5)}`
    console.log(`  requisition ${req.refNo}`)

    // 4. The letter
    await new Promise((r) => setTimeout(r, 800))
    await mark(emp, ["Letter PDF"])
    await shot(emp, { id: "submitted", role: "Employee", person: "Nusrat Jahan", title: `${req.refNo} is submitted`, narration: [
      `When she submits, the app writes a formal letter, with its own number.`,
      "She can download it as a PDF, and follow every step from here, until the IT Manager decides.",
    ] })

    // 5. Department check
    const reviewer = await as("reviewer")
    await open(reviewer, `/requisitions/${reqId}`)
    await mark(reviewer, ["Approve"])
    await shot(reviewer, { id: "department-check", role: "Department reviewer", person: "Karim Hossain", title: "Department check", narration: [
      "Next, her department reviewer, Karim, finds it under Waiting for me.",
      "He reads the letter, and approves it. If he rejects it, he has to give a reason, and Nusrat sees it.",
      "HR checks requests from departments that have no reviewer, so nothing gets stuck.",
    ] })
    await deptDecide(reqId, rev.id, { approve: true })

    // 6. IT decision
    const itmPage = await as("itmanager")
    await open(itmPage, `/requisitions/${reqId}`)
    await itmPage.evaluate(() => {
      const l = [...document.querySelectorAll("label")].find((x) => x.innerText.trim().startsWith("Buy it"))
      l?.click()
    })
    await mark(itmPage, ["Buy it", "Confirm decision"])
    await shot(itmPage, { id: "it-decision", role: "IT Manager", person: "Tanvir Rahman", title: "IT decision", narration: [
      "Tanvir, the IT Manager, makes the IT decision.",
      "He can give an item from the store, which reserves it for this request, and goes straight to the handover.",
      "He can buy it, or he can reject it, with a reason. Here, he chooses to buy.",
    ] })
    await itDecide(reqId, itm.id, { decision: "PURCHASE" })

    // 7. What the employee sees now
    await open(emp, `/requisitions/${reqId}`)
    await shot(emp, { id: "employee-processing", role: "Employee", person: "Nusrat Jahan", title: "Being processed", narration: [
      "From now on, Nusrat simply sees that her requisition is approved, and being processed.",
      "Employees never see vendors, quotations, or prices.",
    ] })

    // 8. Quotations
    const vendors = await prisma.vendor.findMany({ orderBy: { name: "asc" }, take: 2 })
    const quotes = []
    for (const [i, v] of vendors.entries()) {
      quotes.push(await addQuotation(reqId, proc.id, { vendorId: v.id, unitPrice: i === 0 ? 118500 : 112000, quantity: 1, otherCharges: 0, warrantyMonths: 36 }))
    }
    const procPage = await as("procurement")
    await open(procPage, `/requisitions/${reqId}`)
    await mark(procPage, ["Lowest total", "Record a quotation"])
    await shot(procPage, { id: "quotations", role: "Procurement", person: "Rumana Islam", title: "Quotations", narration: [
      "Rumana, in Procurement, records a quotation from each approved vendor: the price, the delivery time, and the warranty.",
      "The app marks the cheapest. She chooses one, writes why, and sends her choice to the IT Manager for approval.",
    ] })
    const cheapest = quotes.reduce((a, b) => (Number(a.unitPrice) <= Number(b.unitPrice) ? a : b))
    await selectQuotation(cheapest.id, proc.id, "Cheapest, with the same warranty")
    await submitSelection(reqId, proc.id)
    await decideQuotation(reqId, itm.id, { approve: true })

    // 9. Purchase order
    const po = await prisma.purchaseOrder.findFirstOrThrow({ where: { requisitionId: reqId } })
    await submitPo(po.id, proc.id)
    await open(itmPage, `/purchase-orders/${po.id}`)
    await mark(itmPage, ["Approve and email vendor"])
    await shot(itmPage, { id: "purchase-order", role: "IT Manager", person: "Tanvir Rahman", title: "Purchase order", narration: [
      "Once the choice is approved, the purchase order is drafted automatically.",
      "Procurement checks the address and terms, and submits it.",
      "The IT Manager approves it, and the vendor is emailed once, with Procurement copied. Every email is recorded.",
    ] })
    await decidePo(po.id, itm.id, { approve: true })

    // 9b. The trail
    await open(itmPage, `/requisitions/${reqId}`)
    await mark(itmPage, ["Who has had it"])
    await itmPage.evaluate(() => window.scrollBy(0, 220))
    await new Promise((r) => setTimeout(r, 300))
    await shot(itmPage, { id: "trail", role: "IT Manager", person: "Tanvir Rahman", title: "Who has had it", narration: [
      "At any moment, the requisition shows who has had it: every stage, who held it, when it arrived, and who moved it on.",
      "This trail is written by the app itself, and it can never be edited or deleted.",
    ] })

    // 10. Receiving
    const storePage = await as("store")
    await open(storePage, `/receiving/${po.id}`)
    const fields = await storePage.$$("main input:not([type=file]):not([type=date])")
    for (const [i, v] of ["INV-88213", "112000", serial, "HP", "EliteBook 840 G11"].entries()) if (fields[i]) await fields[i]!.type(v)
    await mark(storePage, ["Invoice", "Record 1 unit"])
    await shot(storePage, { id: "receiving", role: "Store", person: "Jahid Hasan", title: "Record the delivery", narration: [
      "When the delivery arrives, Jahid, in the Store, opens Receiving.",
      "On a phone, he can photograph the invoice, and the app reads the invoice number, date, and total, for him to check.",
      "He types each unit's serial number, and records the delivery. QC is told automatically.",
    ] })
    const grn = await receive(po.id, store.id, { invoiceNo: "INV-88213", invoiceTotal: 112000, units: [{ serialNumber: serial, brand: "HP", model: "EliteBook 840 G11" }] })
    const unitId = grn.units[0]!.id

    // 11. QC
    const qcPage = await as("qc")
    await open(qcPage, `/qc/${unitId}`)
    await qcPage.evaluate(() => {
      document.querySelectorAll<HTMLElement>("[role=checkbox], input[type=checkbox]").forEach((c) => c.click())
    })
    await mark(qcPage, ["Pass"])
    await shot(qcPage, { id: "qc", role: "QC", person: "Mitu Das", title: "Quality check", narration: [
      "Mitu, in QC, inspects each unit against its category's checklist.",
      "A pass gives the item its Asset Tag, starts its warranty, and reserves it for the request.",
      "A fail sends it back to the vendor, and the Store waits for a replacement.",
    ] })
    const checklist = laptop.qcChecklist as string[]
    await inspect(unitId, qc.id, { checklist: checklist.map((item) => ({ item, ok: true })), result: "PASS" })
    // 11b. The same work on a phone: the store's list, with a replacement still to come after a QC fail
    const phoneCtx = await browser.createBrowserContext()
    const phone = await phoneCtx.newPage()
    await phone.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    await phone.goto(`${BASE}/login`, { waitUntil: "networkidle2" })
    await phone.type('input[type="email"]', "demo@store.com")
    await phone.type('input[type="password"]', PASSWORD)
    await Promise.all([phone.waitForNavigation({ waitUntil: "networkidle2" }), phone.keyboard.press("Enter")])
    await open(phone, "/receiving")
    await shot(phone, { id: "phone", role: "Store", person: "Jahid Hasan", title: "On a phone", narration: [
      "The Store and QC work at the shelf, so every screen works on a phone.",
      "Here, Jahid's list shows an older order for two monitors. QC failed one of them, so the order came back to his list, and he waits for the vendor's replacement.",
    ] })
    await phoneCtx.close()

    const asset = await prisma.asset.findFirstOrThrow({ where: { serialNumber: serial }, orderBy: { createdAt: "desc" } })

    // 12. The tagged item
    await open(itmPage, `/assets/${asset.id}`)
    await mark(itmPage, ["Tag label"])
    await shot(itmPage, { id: "asset-tag", role: "QC", person: "Mitu Das", title: `Asset Tag ${asset.assetTag}`, narration: [
      "Labels print on A4 sticker sheets, with a QR code, so anyone can scan an item and see its history.",
    ] })

    // 13. Handover
    const itoPage = await as("itofficer")
    await open(itoPage, `/requisitions/${reqId}`)
    await itoPage.evaluate(() => {
      const t = [...document.querySelectorAll<HTMLInputElement>("input")].find((x) => x.placeholder?.startsWith("e.g. with charge"))
      t?.focus()
    })
    await itoPage.keyboard.type("With charger and bag")
    await mark(itoPage, ["Hand over"])
    await shot(itoPage, { id: "handover", role: "IT Officer", person: "Sabbir Ahmed", title: "Hand over", narration: [
      "Sabbir, the IT Officer, opens the request from Home. The handover panel lists the reserved item.",
      "He notes its condition, and hands it over. Nothing can be handed over without an Asset Tag.",
    ] })
    await handover(reqId, ito.id, { assetId: asset.id, conditionOut: "NEW" })

    // 14. Employee confirms
    await open(emp, "/my-items")
    await mark(emp, ["I have it"])
    await shot(emp, { id: "my-items", role: "Employee", person: "Nusrat Jahan", title: "My items", narration: [
      "Nusrat now sees the laptop under My items, and presses, I have it.",
      "That confirms she received it, and her request is complete.",
    ] })
    await emp.evaluate(() => {
      const b = [...document.querySelectorAll("button")].find((x) => x.innerText.trim() === "I have it")
      b?.click()
    })
    await new Promise((r) => setTimeout(r, 1500))

    // 14b. Notifications
    await open(itmPage, "/notifications")
    await mark(itmPage, ["Notifications"])
    await shot(itmPage, { id: "notifications", role: "IT Manager", person: "Tanvir Rahman", title: "Notifications", narration: [
      "Along the way, every step told the next person what to do, with a notification in the app, and an email.",
      "Tanvir's list shows each one, newest first, and every line opens the right page.",
    ] })

    // 15. Tracking
    const mgmt = await as("management")
    await open(mgmt, "/tracking")
    await shot(mgmt, { id: "tracking", role: "Management", person: "Shahidul Alam", title: "Tracking board", narration: [
      "Management, and the IT Manager, see every open request on the Tracking board: the stage it's at, who has it, and for how many days.",
      "Stuck requests are emailed every day, with a summary every Sunday.",
    ] })

    // 16. Reports
    await open(mgmt, "/reports")
    await new Promise((r) => setTimeout(r, 1200))
    await mgmt.evaluate(() => window.scrollBy(0, 400))
    await new Promise((r) => setTimeout(r, 600))
    await shot(mgmt, { id: "reports", role: "Management", person: "Shahidul Alam", title: "Reports", narration: [
      "Reports shows charts, like warranties ending soon, purchases by vendor, days at each stage, and QC results by vendor.",
      "Below them are the reports themselves, and every one downloads as Excel, or PDF.",
    ] })

    // 17. Item history
    await open(itmPage, `/assets/${asset.id}`)
    await mark(itmPage, ["History"])
    await shot(itmPage, { id: "item-history", role: "IT Manager", person: "Tanvir Rahman", title: "Every item keeps its history", narration: [
      "Each item keeps its full history: who held it, when, and in what condition.",
      "Items can be taken back, given to someone else, or retired, and every correction is recorded. Nothing is ever deleted.",
    ] })

    // 18. Admin
    const admin = await as("admin")
    await open(admin, "/admin/users")
    await shot(admin, { id: "admin", role: "System Administrator", person: "Pilot Admin", title: "Users and settings", narration: [
      "Finally, the System Administrator manages users, roles, and permissions, along with departments, categories, and settings.",
    ] })

    // 19. Close on the employee's home
    await open(emp, "/")
    await shot(emp, { id: "close", role: "Everyone", person: "", title: "Start with Waiting for me", narration: [
      "That's the whole journey.",
      "Sign in with your own account, and look at Waiting for me. It always tells you what to do next.",
      "Your role's one-page guide has the details. Thank you.",
    ] })

    fs.writeFileSync(path.join(OUT, "scenes.json"), JSON.stringify({ refNo: req.refNo, assetTag: asset.assetTag, scenes }, null, 2))
    console.log(`wrote ${scenes.length} scenes to ${OUT}`)
  } finally {
    await browser.close()
  }
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err)
      process.exitCode = 1
    })
    .finally(async () => {
      await prisma.$disconnect()
      process.exit()
    })
}
