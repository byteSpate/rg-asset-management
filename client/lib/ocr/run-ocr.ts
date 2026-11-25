/**
 * Runs Tesseract.js in the browser (02 §6: OCR never runs on the server).
 * Loaded on demand so the 2+ MB engine stays off every other page.
 * Ruling (P3 plan): English data comes from Tesseract's default CDN until
 * eng.traineddata is copied into /public/tessdata at go-live.
 */
export async function runOcr(file: Blob, onProgress?: (fraction: number) => void): Promise<{ text: string; durationMs: number }> {
  const started = performance.now()
  const { recognize } = await import("tesseract.js")
  const result = await recognize(file, "eng", {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(m.progress)
    },
  })
  return { text: result.data.text, durationMs: Math.round(performance.now() - started) }
}
