// Design tokens as TypeScript. The same values live in app/globals.css (@theme).
// tokens.test.ts keeps the two in step.

/** Font sizes in px. Nothing is under 12. */
export const TYPE_SCALE = {
  "caption": 12,
  "body-sm": 13,
  "body": 14,
  "lead": 15,
  "title-sm": 16,
  "title": 18,
  "heading": 22,
  "display": 28,
} as const

/** Big sizes for the landing page, sign-in page, clock and the 404. Not for app screens. */
export const BIG_SCALE = {
  "stat": 32,
  "hero-sm": 40,
  "hero": 60,
  "giant": 80,
} as const

export type TypeName = keyof typeof TYPE_SCALE

/** Named colors. Hex is lower case so the test can match it in the CSS. */
export const PALETTE = {
  "brand": "#15a64d",
  "brand-strong": "#0e7a38",
  "brand-deep": "#0b4f27",
  "brand-tint": "#e8f5ec",
  "sun": "#fcb813",
  "sun-tint": "#fef4d8",
  "sun-ink": "#6e4a00",
  "ink": "#231f20",
  "ink-strong": "#141112",
  "ink-body": "#2b2627",
  "ink-soft": "#49423f",
  "ink-muted": "#675f5c",
  "line": "#e5e2da",
  "line-strong": "#cfcac0",
  "surface": "#ffffff",
  "surface-subtle": "#f7f7f3",
  "surface-sunken": "#efede6",
  "surface-hover": "#f3f2ec",
  "info": "#1f5fa8",
  "info-ink": "#174a84",
  "info-tint": "#eaf1fa",
  "success": "#0e7a38",
  "success-tint": "#e8f5ec",
  "success-line": "#c4e5cf",
  "warning": "#6e4a00",
  "warning-tint": "#fef4d8",
  "warning-line": "#f6dc96",
  "danger": "#b3261e",
  "danger-tint": "#fcf1f0",
  "danger-line": "#f1d2cf",
  "focus": "#0e7a38",
} as const

export type ColorName = keyof typeof PALETTE

/** Text and background pairs that are used together. Each must pass WCAG AA. */
export const TEXT_ON_SURFACE_PAIRS: ReadonlyArray<readonly [ColorName, ColorName]> = [
  ["ink", "surface"],
  ["ink-body", "surface"],
  ["ink-soft", "surface"],
  ["ink-muted", "surface"],
  ["ink-muted", "surface-subtle"],
  ["ink-muted", "surface-sunken"],
  ["ink-muted", "surface-hover"],
  ["surface", "ink"],
  ["surface", "ink-strong"],
  ["danger", "surface"],
  ["danger", "danger-tint"],
  ["warning", "surface"],
  ["warning", "warning-tint"],
  ["success", "surface"],
  ["success", "success-tint"],
  ["info", "surface"],
  ["info-ink", "info-tint"],
  ["surface", "info"],
  // Sunrise brand pairs
  ["surface", "brand-strong"],
  ["brand-strong", "surface"],
  ["brand-strong", "surface-subtle"],
  ["surface", "brand-deep"],
  ["sun", "brand-deep"],
  ["brand-deep", "surface"],
  ["ink", "sun"],
  ["sun-ink", "sun-tint"],
  ["ink", "surface-subtle"],
]

function channel(v: number): number {
  const s = v / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const h = hex.replace("#", "")
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two hex colors. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
