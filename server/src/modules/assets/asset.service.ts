import { env } from "../../config/env"
import prisma from "../../config/prisma"
import { renderPdf } from "../../core/pdf"
import { getAccess, type Access } from "../../core/permissions.service"
import type { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { renderLabelSheet, type Label } from "./asset.labels"
import { serializeAsset, type AssetView } from "./asset.serialize"

export const ASSET_INCLUDE = {
  category: { select: { id: true, name: true, code: true } },
  vendor: { select: { id: true, name: true } },
  reservedFor: { select: { id: true, refNo: true } },
} satisfies Prisma.AssetInclude

/** P3: who sees items and prints labels. P4 widens this (an employee's own items). */
async function requireItemViewer(viewerId: string): Promise<Access> {
  const access = await getAccess(viewerId)
  const p = access.permissions
  if (!(p.has("asset.view_all") || p.has("receiving.manage") || p.has("qc.inspect"))) throw new AppError(404, "Item not found")
  return access
}

export async function getAsset(id: string, viewerId: string): Promise<AssetView> {
  const access = await requireItemViewer(viewerId)
  const a = await prisma.asset.findUnique({ where: { id }, include: ASSET_INCLUDE })
  if (!a) throw new AppError(404, "Item not found")
  return serializeAsset(a, access.permissions)
}

const toLabel = (a: { id: string; assetTag: string; name: string }): Label => ({ tag: a.assetTag, name: a.name, url: `${env.APP_URL}/assets/${a.id}` })

export async function assetLabels(id: string, viewerId: string): Promise<Label[]> {
  await requireItemViewer(viewerId)
  const a = await prisma.asset.findUnique({ where: { id } })
  if (!a) throw new AppError(404, "Item not found")
  return [toLabel(a)]
}

export async function receiptLabels(receiptId: string, viewerId: string): Promise<Label[]> {
  await requireItemViewer(viewerId)
  const g = await prisma.goodsReceipt.findUnique({ where: { id: receiptId } })
  if (!g) throw new AppError(404, "Delivery not found")
  const assets = await prisma.asset.findMany({ where: { receivedUnit: { receiptId } }, orderBy: { assetTag: "asc" } })
  return assets.map(toLabel)
}

export async function labelsPdf(labels: Label[]): Promise<Buffer> {
  if (labels.length === 0) throw new AppError(409, "No items have passed QC on this delivery yet.")
  return renderPdf(await renderLabelSheet(labels), { format: "A4", printBackground: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } })
}
