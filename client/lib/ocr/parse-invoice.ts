/**
 * Reads the fields the Store checks from Tesseract's text (01-product-design §4 step 6).
 * Label-based and conservative: a field it can't find is left out rather than guessed,
 * and every filled field is shown for checking before saving.
 */
export interface ParsedInvoice {
  invoiceNo?: string
  /** YYYY-MM-DD */
  invoiceDate?: string
  total?: number
  serials: string[]
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const H = "[ \\t]*"

function realDate(y: number, m: number, d: number): string | undefined {
  const t = new Date(Date.UTC(y, m - 1, d))
  if (y < 2000 || y > 2100 || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return undefined
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
}

function findDate(text: string): string | undefined {
  const label = new RegExp(`\\b(?:invoice${H})?date${H}[:.]?${H}`, "i")
  for (const line of text.split(/\r?\n/)) {
    const at = line.search(label)
    if (at < 0) continue
    const rest = line.slice(at).replace(label, "")
    const num = rest.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/)
    if (num) return realDate(+num[3]!, +num[2]!, +num[1]!)
    const word = rest.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ ,-]+(\d{4})/)
    if (word) {
      const m = MONTHS.indexOf(word[2]!.toLowerCase())
      if (m >= 0) return realDate(+word[3]!, m + 1, +word[1]!)
    }
  }
  return undefined
}

function amountsIn(line: string): number[] {
  return [...line.matchAll(/(?:BDT|Tk\.?|৳)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(\.\d{1,2})?(?:\s*\/-)?/gi)]
    .map((m) => Number(m[1]!.replace(/,/g, "") + (m[2] ?? "")))
    .filter((n) => Number.isFinite(n) && n > 0)
}

function findTotal(text: string): number | undefined {
  const lines = text.split(/\r?\n/)
  const strong = lines.filter((l) => /grand\s*total|net\s*payable|total\s*payable/i.test(l))
  const weak = lines.filter((l) => /\btotal\b/i.test(l) && !/sub\s*-?\s*total/i.test(l))
  for (const l of [...strong, ...weak]) {
    const a = amountsIn(l.replace(/^.*?(total|payable)/i, ""))
    if (a.length) return a[a.length - 1]
  }
  return undefined
}

const looksLikeSerial = (t: string) => /^[A-Z0-9][A-Z0-9-]{4,29}$/.test(t) && /\d/.test(t) && /[A-Z]/.test(t)

function findSerials(text: string, quantity: number): string[] {
  const out: string[] = []
  const add = (t: string) => {
    const s = t.trim().toUpperCase().replace(/[.,;]+$/, "")
    if (looksLikeSerial(s) && !out.includes(s)) out.push(s)
  }
  const label = /\b(?:S\/N|SN|serial(?:\s*(?:no|number|#))?)\.?\s*[:#-]?\s*/i
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const m = line.match(label)
    if (!m) continue
    const rest = line.slice(m.index! + m[0].length).trim()
    const inline = rest.split(/[,\s]+/).filter(looksLikeSerialLoose)
    if (inline.length) {
      inline.forEach(add)
      continue
    }
    // A "Serial No" column header: the serial is the last token on the rows below it.
    for (let j = i + 1; j < lines.length; j++) {
      const row = lines[j]!.trim()
      if (!row || /total|payable|amount/i.test(row)) break
      const last = row.split(/\s+/).pop()!
      add(last)
    }
  }
  return out.slice(0, quantity)
}
const looksLikeSerialLoose = (t: string) => looksLikeSerial(t.toUpperCase().replace(/[.,;]+$/, ""))

export function parseInvoiceText(text: string, opts: { quantity: number }): ParsedInvoice {
  const out: ParsedInvoice = { serials: findSerials(text, opts.quantity) }
  const no = text.match(new RegExp(`\\b(?:invoice|inv|bill)\\.?${H}(?:no|number|#)\\.?${H}[:#.]?${H}([A-Z0-9][A-Z0-9/_.-]*[A-Z0-9])`, "i"))
  if (no) out.invoiceNo = no[1]!
  const date = findDate(text)
  if (date) out.invoiceDate = date
  const total = findTotal(text)
  if (total !== undefined) out.total = total
  return { ...(out.invoiceNo ? { invoiceNo: out.invoiceNo } : {}), ...(out.invoiceDate ? { invoiceDate: out.invoiceDate } : {}), ...(out.total !== undefined ? { total: out.total } : {}), serials: out.serials }
}
