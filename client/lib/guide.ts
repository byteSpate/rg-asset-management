/**
 * Plain-words guidance: whose turn it is on a requisition, what they do, what
 * comes after, and what each role does in the app. Text only; the server
 * still decides who may act.
 */
import type { RequisitionCan, Role, StageEntry } from "./api/types"
import { ROLE_LABELS } from "./api/types"
import type { PublicStatus, RequisitionStage } from "./requisitions"

type Fulfilment = "FROM_STORE" | "PURCHASE" | null

interface StageGuide {
  /** Said to the person whose turn it is. */
  doIt: string
  /** What the holder will do, said to everyone else. */
  theyWill: string
  /** What happens after this step. */
  then: string
  /** The server flag that means "you can act here", when the action is on this page. */
  canFlag?: keyof RequisitionCan
  /** Where the action is done when it isn't on this page. */
  link?: { label: string; href: string }
}

const GUIDE: Partial<Record<RequisitionStage, StageGuide>> = {
  DRAFT: {
    doIt: "Finish the form below and press Submit requisition. Until then nobody else sees it.",
    theyWill: "finish the request and send it",
    then: "It goes to the department reviewer to check.",
    canFlag: "edit",
  },
  DEPT_REVIEW: {
    doIt: "Read the request and choose Approve or Reject on the right. A rejection needs a short reason.",
    theyWill: "check the request and approve or reject it",
    then: "If approved, the IT Manager decides how to supply it.",
    canFlag: "deptDecide",
  },
  IT_DECISION: {
    doIt: "Decide on the right: give it from the store (if enough units are free), buy it, or reject it.",
    theyWill: "decide whether to give it from the store or buy it",
    then: "From the store, it goes straight to the IT Officer to hand over. If bought, Procurement collects quotations.",
    canFlag: "itDecide",
  },
  QUOTATION: {
    doIt: "Record the vendors' quotations below, choose one, and send your choice for approval.",
    theyWill: "collect vendor quotations and choose one",
    then: "The IT Manager approves the chosen quotation.",
    canFlag: "manageQuotes",
  },
  QUOTE_APPROVAL: {
    doIt: "Compare the quotations below and approve the chosen one, or send it back to Procurement.",
    theyWill: "approve the chosen quotation or send it back",
    then: "Procurement prepares the purchase order.",
    canFlag: "approveQuote",
  },
  PO_DRAFT: {
    doIt: "Open the purchase order, check the details, and submit it for approval.",
    theyWill: "prepare the purchase order",
    then: "The IT Manager approves the purchase order, and it's emailed to the vendor.",
    canFlag: "managePo",
  },
  PO_APPROVAL: {
    doIt: "Open the purchase order and approve it, or send it back to Procurement.",
    theyWill: "approve the purchase order",
    then: "The order goes to the vendor, and the Store waits for the delivery.",
    canFlag: "approvePo",
  },
  AWAITING_DELIVERY: {
    doIt: "When the vendor delivers, record it on the Receiving page: the invoice and each unit's serial number.",
    theyWill: "record the delivery when it arrives",
    then: "QC inspects each delivered unit.",
    link: { label: "Go to Receiving", href: "/receiving" },
  },
  QC: {
    doIt: "Inspect each delivered unit on the QC page: tick the checklist, then pass or fail it.",
    theyWill: "inspect each delivered unit",
    then: "A unit that passes gets its Asset Tag and is ready to hand over. A failed unit waits for the vendor's replacement.",
    link: { label: "Go to QC", href: "/qc" },
  },
  AWAITING_HANDOVER: {
    doIt: "Print the Asset Tag label, hand the item to the requester, and record the handover on the right.",
    theyWill: "hand the item to the requester",
    then: "The requester confirms they have it, under My items, and the requisition closes.",
  },
}

/** Stages where it's the holder's turn by role alone (no button on the requisition page). */
const ROLE_HELD: Partial<Record<RequisitionStage, Role>> = { AWAITING_DELIVERY: "STORE", QC: "QC", AWAITING_HANDOVER: "IT_OFFICER" }

export interface NextStep {
  mine: boolean
  headline: string
  detail: string
  then: string | null
  holderRole: Role | null
  holderName: string | null
  link?: { label: string; href: string }
}

export function currentEntry(stages: StageEntry[]): StageEntry | undefined {
  return stages.find((s) => s.leftAt === null)
}

/** The holder's role, and their name when the server named a person. */
function holderOf(e: StageEntry | undefined): { role: Role | null; name: string | null } {
  if (!e) return { role: null, name: null }
  return { role: e.holderRole, name: e.holderUserId ? e.holderLabel : null }
}

/** How a holder is named in a sentence: "Waiting for the department reviewer". */
const WHO: Record<Role, string> = {
  EMPLOYEE: "the requester",
  DEPT_REVIEWER: "the department reviewer",
  IT_MANAGER: "the IT Manager",
  IT_OFFICER: "the IT Officer",
  PROCUREMENT: "Procurement",
  STORE: "the Store",
  QC: "QC",
  FINANCE: "Finance",
  MANAGEMENT: "Management",
  SYS_ADMIN: "the System Administrator",
}

export function nextStep(
  r: { stage: RequisitionStage; fulfilment: Fulfilment; stages: StageEntry[]; can: RequisitionCan },
  me: { id: string; role: Role },
): NextStep {
  if (r.stage === "CLOSED") return { mine: false, headline: "Done: the item has been handed over and confirmed.", detail: "Nothing more to do here. The item's history is on its Asset Tag page.", then: null, holderRole: null, holderName: null }
  if (r.stage === "REJECTED") return { mine: false, headline: "This requisition was rejected.", detail: "Nothing more happens to it. The requester can make a new request if needed.", then: null, holderRole: null, holderName: null }
  if (r.stage === "CANCELLED") return { mine: false, headline: "This requisition was cancelled.", detail: "Nothing more happens to it.", then: null, holderRole: null, holderName: null }

  const g = GUIDE[r.stage]!
  const e = currentEntry(r.stages)
  const holder = holderOf(e)
  const byFlag = g.canFlag ? r.can[g.canFlag] : false
  const byPerson = !!e?.holderUserId && e.holderUserId === me.id
  const byRole = ROLE_HELD[r.stage] === me.role
  const mine = byFlag || byPerson || byRole

  if (mine) return { mine, headline: "Your turn", detail: g.doIt, then: g.then, holderRole: holder.role, holderName: holder.name, link: g.link }

  const who = holder.name && holder.role ? `${holder.name} (${ROLE_LABELS[holder.role]})` : holder.role ? WHO[holder.role] : "the next person"
  return { mine, headline: `Waiting for ${who}`, detail: `They will ${g.theyWill}.`, then: g.then, holderRole: holder.role, holderName: holder.name }
}

export type PathState = "done" | "current" | "todo" | "skipped"
export interface PathStep { key: string; label: string; state: PathState }

const PATH: { key: string; label: string; stages: RequisitionStage[]; buying?: boolean }[] = [
  { key: "request", label: "Request", stages: ["DRAFT"] },
  { key: "dept", label: "Dept check", stages: ["DEPT_REVIEW"] },
  { key: "it", label: "IT decision", stages: ["IT_DECISION"] },
  { key: "quotes", label: "Quotations", stages: ["QUOTATION", "QUOTE_APPROVAL"], buying: true },
  { key: "po", label: "Purchase order", stages: ["PO_DRAFT", "PO_APPROVAL"], buying: true },
  { key: "delivery", label: "Delivery", stages: ["AWAITING_DELIVERY"], buying: true },
  { key: "qc", label: "QC", stages: ["QC"], buying: true },
  { key: "handover", label: "Handover", stages: ["AWAITING_HANDOVER"] },
  { key: "done", label: "Done", stages: ["CLOSED"] },
]

/** The whole route, with this requisition's place on it. Rejected and cancelled ones stop where they were. */
export function pathSteps(stage: RequisitionStage, fulfilment: Fulfilment, lastOpenStage?: RequisitionStage): PathStep[] {
  const at = stage === "REJECTED" || stage === "CANCELLED" ? lastOpenStage ?? "DRAFT" : stage
  const idx = PATH.findIndex((p) => p.stages.includes(at))
  const ended = stage === "REJECTED" || stage === "CANCELLED"
  return PATH.map((p, i) => {
    if (p.buying && fulfilment === "FROM_STORE") return { key: p.key, label: p.label, state: "skipped" }
    if (stage === "CLOSED") return { key: p.key, label: p.label, state: "done" }
    if (i < idx) return { key: p.key, label: p.label, state: "done" }
    if (i === idx) return { key: p.key, label: p.label, state: ended ? "done" : "current" }
    return { key: p.key, label: p.label, state: ended ? "skipped" : "todo" }
  })
}

const TODO: Record<string, string> = {
  REQ_DRAFT: "Finish and send your request",
  REQ_DEPT_REVIEW: "Approve or reject the request",
  REQ_IT_DECISION: "Decide: from store, buy, or reject",
  REQ_QUOTATION: "Record quotations and choose one",
  REQ_QUOTE_APPROVAL: "Approve the chosen quotation",
  REQ_PO_DRAFT: "Prepare and submit the purchase order",
  REQ_PO_APPROVAL: "Approve the purchase order",
  PO_SEND_FAILED: "Send the purchase order again",
  PO_RECEIVE: "Record the delivery when it arrives",
  QC_CHECK: "Inspect the delivered units",
  REQ_HANDOVER: "Hand the item over",
  ACKNOWLEDGE: "Confirm you have the item",
  ASSET_CHECK: "Check the returned item",
  QC_RECHECK: "Re-check the item",
  USEFUL_LIFE: "Confirm the useful life",
}

export function whatToDo(kind: string, stageLabel: string): string {
  return TODO[kind] ?? stageLabel
}

export const ROLE_GUIDE: Record<Role, { does: string; cta?: { label: string; href: string } }> = {
  EMPLOYEE: { does: "You ask for the items you need for work, follow your requests, and confirm when an item reaches you.", cta: { label: "Request an item", href: "/requisitions/new" } },
  DEPT_REVIEWER: { does: "You check your department's requests and approve or reject them before they go to IT.", cta: { label: "See requisitions", href: "/requisitions" } },
  IT_MANAGER: { does: "You decide how each approved request is supplied (from the store or bought), and approve quotations and purchase orders.", cta: { label: "See requisitions", href: "/requisitions" } },
  IT_OFFICER: { does: "You hand items to the people who asked for them, and check items that come back.", cta: { label: "See items", href: "/items" } },
  PROCUREMENT: { does: "You collect vendor quotations, choose the best one, and prepare purchase orders.", cta: { label: "See purchase orders", href: "/purchase-orders" } },
  STORE: { does: "You record deliveries from vendors: the invoice and each unit's serial number.", cta: { label: "Go to Receiving", href: "/receiving" } },
  QC: { does: "You inspect each delivered unit against its checklist and pass or fail it. A passed unit gets its Asset Tag.", cta: { label: "Go to QC", href: "/qc" } },
  FINANCE: { does: "You can see every item the company owns, who holds it, and the reports. Prices and vendors are not shown to you.", cta: { label: "See reports", href: "/reports" } },
  MANAGEMENT: { does: "You follow every request from start to finish and read the reports. You don't need to act on anything.", cta: { label: "See tracking", href: "/tracking" } },
  SYS_ADMIN: { does: "You set the app up: people, departments, categories and settings.", cta: { label: "Manage users", href: "/admin/users" } },
}

/** Demo mode: set NEXT_PUBLIC_DEMO_MODE=1 on the client build. Off for the real pilot. */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "1"

/**
 * The shared demo password, filled in when a demo account is picked. Set
 * NEXT_PUBLIC_DEMO_PASSWORD on the client build (it ends up in the page, so
 * only for a demo with demo data). Unset: people type it themselves.
 */
export const DEMO_PASSWORD = DEMO_MODE ? (process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? "") : ""

export const DEMO_ACCOUNTS: { role: Role; label: string; email: string; name: string }[] = [
  { role: "EMPLOYEE", label: "Employee", email: "demo@employee.com", name: "Nusrat Jahan" },
  { role: "DEPT_REVIEWER", label: "Department reviewer", email: "demo@reviewer.com", name: "Karim Hossain" },
  { role: "IT_MANAGER", label: "IT Manager", email: "demo@itmanager.com", name: "Tanvir Rahman" },
  { role: "PROCUREMENT", label: "Procurement", email: "demo@procurement.com", name: "Rumana Islam" },
  { role: "STORE", label: "Store", email: "demo@store.com", name: "Jahid Hasan" },
  { role: "QC", label: "QC", email: "demo@qc.com", name: "Mitu Das" },
  { role: "IT_OFFICER", label: "IT Officer", email: "demo@itofficer.com", name: "Sabbir Ahmed" },
  { role: "MANAGEMENT", label: "Management", email: "demo@management.com", name: "Shahidul Alam" },
  { role: "SYS_ADMIN", label: "Admin", email: "demo@admin.com", name: "Pilot Admin" },
]

export function demoAccountFor(role: Role | null): (typeof DEMO_ACCOUNTS)[number] | undefined {
  return role ? DEMO_ACCOUNTS.find((a) => a.role === role) : undefined
}

/** What the requester reads under their status (they don't see who holds it after the IT decision). */
export const REQUESTER_NEXT: Record<PublicStatus, string> = {
  DRAFT: "Finish the request and send it. Nobody else sees it until you do.",
  WITH_DEPARTMENT: "Your department reviewer will approve or reject it. You'll get a notification either way.",
  WITH_IT_MANAGER: "The IT Manager will decide whether to give it from the store or buy it. You'll get a notification.",
  PROCESSING: "IT is getting the item for you. You'll get a notification when it's ready, and then confirm under My items that you have it.",
  REJECTED: "Nothing more happens to this one. You can make a new request if you still need the item.",
  CANCELLED: "Nothing more happens to this one.",
  COMPLETED: "It's yours. You'll find it under My items.",
}
