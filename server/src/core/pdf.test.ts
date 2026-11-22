import { beforeEach, describe, expect, it, vi } from "vitest"

const { launch, page } = vi.hoisted(() => {
  const page = { setContent: vi.fn(), pdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])), close: vi.fn(async () => {}) }
  const browser = { newPage: vi.fn(async () => page), connected: true, close: vi.fn() }
  return { page, launch: vi.fn(async () => browser) }
})
vi.mock("puppeteer-core", () => ({ default: { launch } }))
vi.mock("@sparticuz/chromium", () => ({ default: { executablePath: vi.fn(async () => "/tmp/chromium"), args: ["--sparticuz"] } }))

import { __resetBrowserForTests, renderLetterhead, renderPdf } from "./pdf"

beforeEach(() => {
  vi.clearAllMocks()
  __resetBrowserForTests()
  delete process.env.VERCEL
})

describe("renderPdf", () => {
  it("launches one browser for two renders and returns the PDF bytes", async () => {
    process.env.CHROME_EXECUTABLE_PATH = "/local/chrome"
    const a = await renderPdf("<p>a</p>")
    await renderPdf("<p>b</p>")
    expect(launch).toHaveBeenCalledTimes(1)
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({ executablePath: "/local/chrome" }))
    expect(a.subarray(0, 4).toString()).toBe("%PDF")
    expect(page.close).toHaveBeenCalledTimes(2)
  })
  it("uses @sparticuz/chromium on Vercel", async () => {
    process.env.VERCEL = "1"
    await renderPdf("<p>x</p>")
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({ executablePath: "/tmp/chromium", args: ["--sparticuz"] }))
  })
})

describe("renderLetterhead", () => {
  it("wraps the body with the Rising Group header and escapes the title", () => {
    const html = renderLetterhead("PDF <check>", "<p>body</p>")
    expect(html).toContain("Rising Group")
    expect(html).toContain("PDF &lt;check&gt;")
    expect(html).toContain("<p>body</p>")
  })
})
