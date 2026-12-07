import { api } from "./api/app"

/** Opens a server-made PDF in a new tab (the PO pattern). */
export function openBlob(blob: Blob): void {
  const url = URL.createObjectURL(blob)
  window.open(url, "_blank", "noopener")
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Straight to Cloudinary with a server signature (D-30: phone photos exceed Vercel's 4.5 MB body cap).
 * Returns what the server records; the folder in publicId proves who uploaded it for what (D-21).
 */
export async function uploadSigned(token: string, kind: string, ownerId: string, file: File): Promise<{ publicId: string; fileName: string; bytes: number; format: string }> {
  const s = await api.signUpload(token, kind, ownerId)
  const form = new FormData()
  form.append("file", file)
  if (s.uploadUrl !== undefined) {
    // The server keeps files on its own disk (development and demos): post to it, signed in as usual.
    form.append("timestamp", String(s.timestamp))
    form.append("signature", s.signature)
    form.append("folder", s.folder)
    form.append("public_id", s.publicId)
    form.append("allowed_formats", s.allowedFormats)
    const res = await fetch(s.uploadUrl, { method: "POST", body: form, headers: { authorization: `Bearer ${token}` } })
    const body = (await res.json().catch(() => null)) as { public_id?: string; bytes?: number; format?: string; error?: string } | null
    if (!res.ok || !body?.public_id) throw new Error(body?.error ?? "The file did not upload. Check the connection and try again.")
    return { publicId: body.public_id, fileName: file.name || "file", bytes: body.bytes ?? file.size, format: body.format ?? (file.type.split("/")[1] || "jpg") }
  }
  form.append("api_key", s.apiKey)
  form.append("timestamp", String(s.timestamp))
  form.append("signature", s.signature)
  form.append("folder", s.folder)
  form.append("public_id", s.publicId)
  form.append("type", s.type)
  form.append("allowed_formats", s.allowedFormats)
  const res = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/${s.resourceType}/upload`, { method: "POST", body: form })
  if (!res.ok) throw new Error("The photo did not upload. Check the connection and try again.")
  const body = (await res.json()) as { public_id: string; bytes: number; format?: string }
  return { publicId: body.public_id, fileName: file.name || "invoice.jpg", bytes: body.bytes, format: body.format ?? (file.type.split("/")[1] || "jpg") }
}

/** Saves a blob under `name` (Excel downloads, templates). */
export function saveBlob(blob: Blob, name: string): void {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
