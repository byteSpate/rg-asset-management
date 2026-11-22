"use client"

import { useSession } from "./session-context"

/** The current access token; components under (app) only render once signed in. */
export function useToken(): string {
  const { accessToken } = useSession()
  return accessToken ?? ""
}
