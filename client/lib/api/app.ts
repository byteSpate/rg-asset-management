import { apiFetch, apiFetchBlob } from "./client"
import type { DashboardCharts, ReportTable, AppNotification, Asset, Condition, CorrectableField, HistoryEvent, AwaitingDeliveryRow, QcChecklistAnswer, QcQueueRow, QcUnit, Receipt, ReceiveBody, ReceiveForm, Category, Department, DraftBody, PoRow, PurchaseOrder, Quotation, QuotationBody, Vendor, RequesterRequisition, Requisition, RequisitionRow, Role, TrackingRow, UserAccount, UserDetail, SummaryCard, WaitingItem } from "./types"
import type { PermissionKey } from "@/lib/permissions"

type T = string

export const api = {
  waiting: (t: T) => apiFetch<{ items: WaitingItem[] }>("/api/dashboard/waiting", { accessToken: t }),
  summary: (t: T) => apiFetch<{ cards: SummaryCard[] }>("/api/dashboard/summary", { accessToken: t }),

  notifications: (t: T, unread = false) => apiFetch<{ notifications: AppNotification[] }>(`/api/notifications?limit=50${unread ? "&unread=1" : ""}`, { accessToken: t }),
  unreadCount: (t: T) => apiFetch<{ count: number }>("/api/notifications/unread-count", { accessToken: t }),
  markRead: (t: T, id: string) => apiFetch<void>(`/api/notifications/${id}/read`, { method: "POST", accessToken: t }),
  markAllRead: (t: T) => apiFetch<void>("/api/notifications/read-all", { method: "POST", accessToken: t }),

  departments: (t: T, all = false) => apiFetch<{ departments: Department[] }>(`/api/departments${all ? "?all=1" : ""}`, { accessToken: t }),
  createDepartment: (t: T, body: { code: string; name: string }) => apiFetch<{ department: Department }>("/api/departments", { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateDepartment: (t: T, id: string, body: Partial<Department>) => apiFetch<{ department: Department }>(`/api/departments/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),

  users: (t: T, f: { q?: string; departmentId?: string; role?: Role | ""; active?: string }) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v))
    return apiFetch<{ users: UserAccount[] }>(`/api/users?${p}`, { accessToken: t })
  },
  user: (t: T, id: string) => apiFetch<{ user: UserDetail }>(`/api/users/${id}`, { accessToken: t }),
  createUser: (t: T, body: Record<string, unknown>) => apiFetch<{ user: UserAccount }>("/api/users", { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateUser: (t: T, id: string, body: Record<string, unknown>) => apiFetch<{ user: UserAccount }>(`/api/users/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),
  deactivate: (t: T, id: string) => apiFetch<void>(`/api/users/${id}/deactivate`, { method: "POST", accessToken: t }),
  reactivate: (t: T, id: string) => apiFetch<void>(`/api/users/${id}/reactivate`, { method: "POST", accessToken: t }),
  resendInvite: (t: T, id: string) => apiFetch<void>(`/api/users/${id}/resend-invite`, { method: "POST", accessToken: t }),
  setPermission: (t: T, id: string, key: PermissionKey, granted: boolean | null) =>
    apiFetch<void>(`/api/users/${id}/permissions/${key}`, { method: "PUT", accessToken: t, body: JSON.stringify({ granted }) }),
  sendPendingInvites: (t: T) => apiFetch<{ sent: number; remaining: number }>("/api/users/invites/send-pending", { method: "POST", accessToken: t }),

  settings: (t: T) => apiFetch<{ settings: Record<string, unknown> }>("/api/settings", { accessToken: t }),
  saveSetting: (t: T, key: string, value: unknown) => apiFetch<void>(`/api/settings/${key}`, { method: "PUT", accessToken: t, body: JSON.stringify({ value }) }),
  categories: (t: T, all = false) => apiFetch<{ categories: Category[] }>(`/api/categories${all ? "?all=1" : ""}`, { accessToken: t }),
  createCategory: (t: T, body: Omit<Category, "id" | "isActive">) => apiFetch<{ category: Category }>("/api/categories", { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateCategory: (t: T, id: string, body: Partial<Category>) => apiFetch<{ category: Category }>(`/api/categories/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),

  requisitions: (t: T, f: { scope: "mine" | "dept_review" | "it_decision" | "buying" | "all"; stage?: string; q?: string }) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v))
    return apiFetch<{ requisitions: RequisitionRow[] }>(`/api/requisitions?${p}`, { accessToken: t })
  },
  requisition: (t: T, id: string) => apiFetch<{ requisition: Requisition | RequesterRequisition }>(`/api/requisitions/${id}`, { accessToken: t }),
  createRequisition: (t: T, body: DraftBody) => apiFetch<{ requisition: Requisition }>("/api/requisitions", { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateRequisition: (t: T, id: string, body: Partial<DraftBody>) => apiFetch<{ requisition: Requisition }>(`/api/requisitions/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),
  submitRequisition: (t: T, id: string) => apiFetch<{ requisition: Requisition }>(`/api/requisitions/${id}/submit`, { method: "POST", accessToken: t }),
  deptDecision: (t: T, id: string, body: { approve: boolean; note?: string }) => apiFetch<{ requisition: Requisition }>(`/api/requisitions/${id}/dept-decision`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  itDecision: (t: T, id: string, body: { decision: "FROM_STORE" | "PURCHASE" | "REJECT"; assetIds?: string[]; note?: string }) =>
    apiFetch<{ requisition: Requisition }>(`/api/requisitions/${id}/it-decision`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  cancelRequisition: (t: T, id: string, note?: string) => apiFetch<{ requisition: Requisition | RequesterRequisition }>(`/api/requisitions/${id}/cancel`, { method: "POST", accessToken: t, body: JSON.stringify({ note }) }),
  tracking: (t: T) => apiFetch<{ rows: TrackingRow[] }>("/api/requisitions/tracking", { accessToken: t }),
  availableAssets: (t: T, categoryId: string) =>
    apiFetch<{ assets: { id: string; assetTag: string; name: string; serialNumber: string | null }[] }>(`/api/requisitions/available-assets?categoryId=${encodeURIComponent(categoryId)}`, { accessToken: t }),
  letterPdf: async (t: T, id: string) => (await apiFetchBlob(`/api/requisitions/${id}/letter.pdf`, { accessToken: t })).blob,

  vendors: (t: T, f: { all?: boolean; q?: string } = {}) => {
    const p = new URLSearchParams()
    if (f.all) p.set("all", "1")
    if (f.q) p.set("q", f.q)
    return apiFetch<{ vendors: Vendor[] }>(`/api/vendors?${p}`, { accessToken: t })
  },
  createVendor: (t: T, body: Partial<Vendor>) => apiFetch<{ vendor: Vendor }>("/api/vendors", { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateVendor: (t: T, id: string, body: Partial<Vendor>) => apiFetch<{ vendor: Vendor }>(`/api/vendors/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),

  quotations: (t: T, requisitionId: string) => apiFetch<{ quotations: Quotation[]; cheapestId: string | null }>(`/api/requisitions/${requisitionId}/quotations`, { accessToken: t }),
  addQuotation: (t: T, requisitionId: string, body: QuotationBody) =>
    apiFetch<{ quotation: Quotation }>(`/api/requisitions/${requisitionId}/quotations`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  updateQuotation: (t: T, id: string, body: Partial<QuotationBody>) => apiFetch<{ quotation: Quotation }>(`/api/quotations/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),
  selectQuotation: (t: T, id: string, note: string) => apiFetch<{ quotation: Quotation }>(`/api/quotations/${id}/select`, { method: "POST", accessToken: t, body: JSON.stringify({ note }) }),
  submitQuotations: (t: T, requisitionId: string) => apiFetch<void>(`/api/requisitions/${requisitionId}/quotations/submit`, { method: "POST", accessToken: t }),
  quotationDecision: (t: T, requisitionId: string, body: { approve: boolean; note?: string }) =>
    apiFetch<void>(`/api/requisitions/${requisitionId}/quotation-decision`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  quotationFileUrl: (t: T, id: string) => apiFetch<{ url: string }>(`/api/quotations/${id}/attachment-url`, { accessToken: t }),

  purchaseOrders: (t: T, status?: string) => apiFetch<{ purchaseOrders: PoRow[] }>(`/api/purchase-orders${status ? `?status=${status}` : ""}`, { accessToken: t }),
  purchaseOrder: (t: T, id: string) => apiFetch<{ purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${id}`, { accessToken: t }),
  updatePurchaseOrder: (t: T, id: string, body: { deliveryAddress?: string; terms?: string | null }) =>
    apiFetch<{ purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${id}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) }),
  submitPurchaseOrder: (t: T, id: string) => apiFetch<{ purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${id}/submit`, { method: "POST", accessToken: t }),
  decidePurchaseOrder: (t: T, id: string, body: { approve: boolean; note?: string }) =>
    apiFetch<{ purchaseOrder: PurchaseOrder & { sendStatus?: "SENT" | "LOGGED" | "FAILED" } }>(`/api/purchase-orders/${id}/decision`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  sendPurchaseOrder: (t: T, id: string) => apiFetch<{ status: "SENT" | "LOGGED" | "FAILED"; purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${id}/send`, { method: "POST", accessToken: t }),
  resendPurchaseOrder: (t: T, id: string, note: string) =>
    apiFetch<{ status: "SENT" | "FAILED"; purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${id}/resend`, { method: "POST", accessToken: t, body: JSON.stringify({ note }) }),
  reopenQuotations: (t: T, id: string, note: string) => apiFetch<{ purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${id}/reopen-quotes`, { method: "POST", accessToken: t, body: JSON.stringify({ note }) }),
  purchaseOrderPdf: async (t: T, id: string) => (await apiFetchBlob(`/api/purchase-orders/${id}/pdf`, { accessToken: t })).blob,

  receivingQueue: (t: T) => apiFetch<{ orders: AwaitingDeliveryRow[] }>("/api/receiving", { accessToken: t }),
  receiveForm: (t: T, poId: string) => apiFetch<{ order: ReceiveForm }>(`/api/receiving/po/${poId}`, { accessToken: t }),
  receive: (t: T, poId: string, body: ReceiveBody) => apiFetch<{ receipt: Receipt }>(`/api/receiving/po/${poId}`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  receipt: (t: T, id: string) => apiFetch<{ receipt: Receipt }>(`/api/receipts/${id}`, { accessToken: t }),
  receiptInvoiceUrl: (t: T, id: string) => apiFetch<{ url: string }>(`/api/receipts/${id}/invoice-url`, { accessToken: t }),
  receiptLabelsPdf: async (t: T, id: string) => (await apiFetchBlob(`/api/receipts/${id}/labels.pdf`, { accessToken: t })).blob,
  signUpload: (t: T, kind: string, ownerId: string) =>
    apiFetch<{ cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string; publicId: string; type: string; allowedFormats: string; resourceType: "image" | "raw" }>("/api/uploads/sign", { method: "POST", accessToken: t, body: JSON.stringify({ kind, ownerId }) }),
  qcQueue: (t: T) => apiFetch<{ units: QcQueueRow[] }>("/api/qc", { accessToken: t }),
  qcUnit: (t: T, id: string) => apiFetch<{ unit: QcUnit }>(`/api/qc/units/${id}`, { accessToken: t }),
  inspect: (t: T, id: string, body: { checklist: QcChecklistAnswer[]; result: "PASS" | "FAIL"; note?: string | null }) =>
    apiFetch<{ unit: QcUnit; asset: Asset | null }>(`/api/qc/units/${id}`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  asset: (t: T, id: string) => apiFetch<{ asset: Asset }>(`/api/assets/${id}`, { accessToken: t }),
  assetLabelPdf: async (t: T, id: string) => (await apiFetchBlob(`/api/assets/${id}/label.pdf`, { accessToken: t })).blob,

  people: (t: T, q: string) => apiFetch<{ people: { id: string; fullName: string; idCode: string; department: string }[] }>(`/api/users/directory?q=${encodeURIComponent(q)}`, { accessToken: t }),
  assets: (t: T, f: { q?: string; status?: string; categoryId?: string; unconfirmed?: string } = {}) => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][])
    return apiFetch<{ assets: Asset[] }>(`/api/assets${p.size ? `?${p}` : ""}`, { accessToken: t })
  },
  myItems: (t: T) => apiFetch<{ assets: Asset[] }>("/api/assets/mine", { accessToken: t }),
  assetHistory: (t: T, id: string) => apiFetch<{ events: HistoryEvent[] }>(`/api/assets/${id}/history`, { accessToken: t }),
  handover: (t: T, requisitionId: string, body: { assetId: string; conditionOut: Condition; note?: string | null }) =>
    apiFetch<unknown>(`/api/requisitions/${requisitionId}/handover`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  acknowledge: (t: T, assignmentId: string) => apiFetch<unknown>(`/api/assignments/${assignmentId}/acknowledge`, { method: "POST", accessToken: t }),
  returnAsset: (t: T, id: string, body: { conditionIn: Condition; note?: string | null }) => apiFetch<unknown>(`/api/assets/${id}/return`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  assignAsset: (t: T, id: string, body: { userId: string; conditionOut: Condition; note?: string | null }) => apiFetch<unknown>(`/api/assets/${id}/assign`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  correctHandover: (t: T, id: string, body: { userId: string; reason: string }) => apiFetch<unknown>(`/api/assets/${id}/correct-handover`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  setUsefulLife: (t: T, id: string, months: number) => apiFetch<{ asset: Asset }>(`/api/assets/${id}/useful-life`, { method: "POST", accessToken: t, body: JSON.stringify({ months }) }),
  retireAsset: (t: T, id: string, reason: string) => apiFetch<{ asset: Asset }>(`/api/assets/${id}/retire`, { method: "POST", accessToken: t, body: JSON.stringify({ reason }) }),
  correctAsset: (t: T, id: string, body: { field: CorrectableField; value: string | number | null; reason: string }) => apiFetch<{ asset: Asset }>(`/api/assets/${id}/correct`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  requestRecheck: (t: T, id: string) => apiFetch<{ asset: Asset }>(`/api/assets/${id}/recheck-request`, { method: "POST", accessToken: t }),
  recheck: (t: T, id: string, body: { checklist: QcChecklistAnswer[]; result: "PASS" | "FAIL"; note?: string | null }) => apiFetch<{ asset: Asset }>(`/api/assets/${id}/recheck`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),
  clearCheck: (t: T, id: string, body: { condition: Condition; note?: string | null }) => apiFetch<{ asset: Asset }>(`/api/assets/${id}/check`, { method: "POST", accessToken: t, body: JSON.stringify(body) }),

  report: (t: T, key: string, query: string) => apiFetch<{ report: ReportTable }>(`/api/reports/${key}?${query}`, { accessToken: t }),
  reportFile: async (t: T, key: string, query: string) => (await apiFetchBlob(`/api/reports/${key}?${query}`, { accessToken: t })).blob,
  vendorsFile: async (t: T) => (await apiFetchBlob("/api/vendors/export", { accessToken: t })).blob,
  charts: (t: T) => apiFetch<{ charts: DashboardCharts }>("/api/dashboard/charts", { accessToken: t }),
  importTemplate: async (t: T, base: string) => (await apiFetchBlob(`${base}/template?format=xlsx`, { accessToken: t })).blob,
  settingsHealth: (t: T) => apiFetch<{ missingHolders: PermissionKey[]; departmentsWithoutReviewer: { id: string; name: string }[] }>("/api/settings/health", { accessToken: t }),
}

/** Multipart import calls (preview/commit). The file is a small sheet, ≤ 2 MB. */
export async function uploadImport<R>(t: T, path: "preview" | "commit", file: File, base = "/api/users/import"): Promise<R> {
  const form = new FormData()
  form.append("file", file)
  const res = await fetch(`${base}/${path}`, { method: "POST", body: form, headers: { Authorization: `Bearer ${t}` }, credentials: "include" })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const { error, ...details } = body as Record<string, unknown>
    const { ApiError } = await import("./client")
    throw new ApiError(res.status, typeof error === "string" ? error : "Upload failed", details)
  }
  return body as R
}
