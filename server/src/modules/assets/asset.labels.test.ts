import { describe, expect, it } from "vitest"

import { renderLabelSheet } from "./asset.labels"

const label = (i: number) => ({ tag: `RG-AST-${String(i).padStart(5, "0")}`, name: "Dell Latitude", url: `http://app.test/assets/${i}` })

describe("renderLabelSheet", () => {
  it("prints the tag, the name and a QR image per label", async () => {
    const html = await renderLabelSheet([label(1)])
    expect(html).toContain("RG-AST-00001")
    expect(html).toContain("Dell Latitude")
    expect(html.match(/<img src="data:image\/png;base64,/g)).toHaveLength(1)
  })
  it("starts a new A4 page after 24 labels", async () => {
    const html = await renderLabelSheet(Array.from({ length: 25 }, (_, i) => label(i + 1)))
    expect(html.match(/class="page"/g)).toHaveLength(2)
    expect(html.match(/page-break-after/g)?.length).toBeGreaterThanOrEqual(1)
  })
  it("escapes the text", async () => {
    const html = await renderLabelSheet([{ tag: "RG-AST-00001", name: "<script>x</script>", url: "http://app.test/assets/1" }])
    expect(html).not.toContain("<script>x")
    expect(html).toContain("&lt;script&gt;")
  })

  it("fills a partial sheet from the top-left so stickers line up with the paper's cells", async () => {
    const html = await renderLabelSheet([label(1)])
    expect(html).not.toMatch(/align-content:\s*center/)
    expect(html).toMatch(/align-content:\s*start/)
  })
})
