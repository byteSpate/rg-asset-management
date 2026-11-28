// Vercel type-checks only what src/index.ts reaches, so the req.user / req.access types must be pulled in here.
/// <reference path="./types/express.d.ts" />
import cookieParser from "cookie-parser"
import cors from "cors"
import express, { type Router } from "express"
import helmet from "helmet"

import { mountApiDocs } from "./apiDocs"
import { parseOrigins } from "./config/cors"
import { env } from "./config/env"
import { compressResponses } from "./middleware/compress"
import { errorHandler } from "./middleware/errorHandler"
import authRoutes from "./modules/auth/auth.routes"
import dashboardRoutes from "./modules/dashboard/dashboard.routes"
import categoryRoutes from "./modules/categories/categories.routes"
import requisitionRoutes from "./modules/requisitions/requisition.routes"
import vendorRoutes from "./modules/vendors/vendors.routes"
import poRoutes from "./modules/purchaseOrders/po.routes"
import { receiptRoutes, receivingRoutes } from "./modules/receiving/receiving.routes"
import qcRoutes from "./modules/qc/qc.routes"
import { assetRoutes, receiptLabelRoutes } from "./modules/assets/asset.routes"
import assignmentRoutes from "./modules/assignments/assignment.routes"
import reportRoutes from "./modules/reports/reports.routes"
import goliveRoutes from "./modules/golive/golive.routes"
import { quotationRoutes, requisitionQuotationRoutes } from "./modules/quotations/quotation.routes"
import departmentRoutes from "./modules/departments/departments.routes"
import healthRoutes from "./modules/health/health.routes"
import jobRoutes from "./modules/jobs/jobs.routes"
import uploadRoutes from "./modules/uploads/uploads.routes"
import notificationRoutes from "./modules/notifications/notifications.routes"
import userRoutes from "./modules/users/users.routes"
import settingsRoutes from "./modules/settings/settings.routes"

/** JSON bodies only; files go straight to Cloudinary, imports through multer (2 MB). */
export const JSON_BODY_LIMIT_BYTES = 256 * 1024

const app = express()

// Vercel's edge forwards the client address in X-Forwarded-For. Without this,
// req.ip is the proxy's, and the login rate limit would share one bucket.
app.set("trust proxy", 1)

app.use(helmet())
app.use(cors({ origin: parseOrigins(env.CORS_ORIGINS, env.CLIENT_ORIGIN), credentials: true }))
app.use(cookieParser())
app.use(express.json({ limit: JSON_BODY_LIMIT_BYTES }))
app.use(compressResponses())

/** Every router and its mount path, listed once so the API docs can find them. */
const mounts: [string, Router][] = [
  ["/api/health", healthRoutes],
  ["/api/auth", authRoutes],
  ["/api/users", userRoutes],
  ["/api/departments", departmentRoutes],
  ["/api/categories", categoryRoutes],
  ["/api/requisitions", requisitionQuotationRoutes],
  ["/api/requisitions", requisitionRoutes],
  ["/api/quotations", quotationRoutes],
  ["/api/purchase-orders", poRoutes],
  ["/api/receiving", receivingRoutes],
  ["/api/receipts", receiptRoutes],
  ["/api/qc", qcRoutes],
  ["/api/receipts", receiptLabelRoutes],
  ["/api/assets", assetRoutes],
  ["/api", assignmentRoutes],
  ["/api/reports", reportRoutes],
  ["/api/golive", goliveRoutes],
  ["/api/vendors", vendorRoutes],
  ["/api/notifications", notificationRoutes],
  ["/api/uploads", uploadRoutes],
  ["/api/jobs", jobRoutes],
  ["/api/settings", settingsRoutes],
  ["/api/dashboard", dashboardRoutes],
]
for (const [path, router] of mounts) app.use(path, router)

mountApiDocs(app, mounts)

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" })
})

app.use(errorHandler)

export default app
