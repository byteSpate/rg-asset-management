import cookieParser from "cookie-parser"
import cors from "cors"
import express from "express"
import helmet from "helmet"

import { parseOrigins } from "./config/cors"
import { env } from "./config/env"
import { compressResponses } from "./middleware/compress"
import { errorHandler } from "./middleware/errorHandler"
import authRoutes from "./modules/auth/auth.routes"
import departmentRoutes from "./modules/departments/departments.routes"
import healthRoutes from "./modules/health/health.routes"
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

app.use("/api/health", healthRoutes)
app.use("/api/auth", authRoutes)
app.use("/api/users", userRoutes)
app.use("/api/departments", departmentRoutes)
app.use("/api/notifications", notificationRoutes)
app.use("/api/settings", settingsRoutes)

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" })
})

app.use(errorHandler)

export default app
