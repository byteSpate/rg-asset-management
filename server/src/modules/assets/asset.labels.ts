import QRCode from "qrcode"

import { escapeHtml as e } from "../../core/pdf"

export interface Label {
  tag: string
  name: string
  url: string
}

const PER_PAGE = 24 // A4, 3 × 8 cells of 70 × 37 mm

/** Sticker sheet HTML: tag in large mono, the item name, and a QR to the asset's page. */
export async function renderLabelSheet(labels: Label[]): Promise<string> {
  const cells = await Promise.all(
    labels.map(async (l) => {
      const qr = await QRCode.toDataURL(l.url, { errorCorrectionLevel: "M", margin: 0, width: 220 })
      return `<div class="cell"><img src="${qr}" alt=""><div class="txt"><div class="tag">${e(l.tag)}</div><div class="name">${e(l.name)}</div><div class="org">Rising Group</div></div></div>`
    })
  )
  const pages: string[] = []
  for (let i = 0; i < cells.length; i += PER_PAGE) pages.push(`<section class="page">${cells.slice(i, i + PER_PAGE).join("")}</section>`)
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: Arial, sans-serif; color: #231f20; }
.page { width: 210mm; height: 297mm; display: grid; grid-template-columns: repeat(3, 70mm); grid-auto-rows: 37mm; align-content: start; padding-top: 0.5mm; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.cell { display: flex; gap: 3mm; align-items: center; padding: 3mm 4mm; overflow: hidden; }
.cell img { width: 26mm; height: 26mm; flex: none; }
.txt { min-width: 0; }
.tag { font-family: "Courier New", monospace; font-weight: 700; font-size: 12pt; letter-spacing: 0.02em; }
.name { font-size: 8pt; margin-top: 1mm; max-height: 2.4em; overflow: hidden; }
.org { font-size: 6.5pt; color: #0b4f27; margin-top: 1mm; text-transform: uppercase; letter-spacing: 0.08em; }
</style></head><body>${pages.join("")}</body></html>`
}
