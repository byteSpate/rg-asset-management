import type { Express, NextFunction, Request, Response, Router } from "express"
import swaggerUi from "swagger-ui-express"

import { env } from "../config/env"
import { buildOpenApi, type Layer, type OpenApiDocument } from "./openapi"

/**
 * Swagger UI at /api/docs and its JSON at /api/docs/openapi.json, built from
 * the live route table (HRMS apiDocs). On by default except in production,
 * where API_DOCS=on turns it on.
 */
export function apiDocsEnabled(): boolean {
  if (env.API_DOCS) return env.API_DOCS === "on"
  return env.NODE_ENV !== "production"
}

export function serversFor(current: string): { url: string; description: string }[] {
  const known = [{ url: `http://localhost:${env.PORT}`, description: "Local" }]
  const here = known.find((s) => s.url === current)
  if (!here) return [{ url: current, description: "This server" }, ...known]
  return [here, ...known.filter((s) => s !== here)]
}

export function mountApiDocs(app: Express, mounts: [string, Router][]): void {
  const prefixes = new Map<unknown, string>(mounts.map(([prefix, router]) => [router, prefix] as [Router, string]))
  let spec: OpenApiDocument | undefined
  const getSpec = () => (spec ??= buildOpenApi((app as unknown as { router: { stack: Layer[] } }).router.stack, prefixes))

  app.get("/api/docs/openapi.json", (req, res, next) => {
    if (!apiDocsEnabled()) return next()
    res.json({ ...getSpec(), servers: serversFor(`${req.protocol}://${req.get("host")}`) })
  })
  app.use(
    "/api/docs",
    (_req: Request, _res: Response, next: NextFunction) => (apiDocsEnabled() ? next() : next("router")),
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
      customSiteTitle: "Rising Group Assets API",
      swaggerOptions: { url: "/api/docs/openapi.json", persistAuthorization: true, docExpansion: "none", tryItOutEnabled: true },
    })
  )
}
