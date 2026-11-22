import type { NextConfig } from "next"

/**
 * Every /api call goes through this app's own origin and is forwarded to the
 * API project (D-30). The browser therefore sees one site: the refresh cookie
 * is first-party and there is no CORS. API_ORIGIN is server-side only.
 */
const API_ORIGIN = process.env.API_ORIGIN ?? "http://localhost:4000"

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }]
  },
}

export default nextConfig
