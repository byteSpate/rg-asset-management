import type { AssetStatus } from "./api/types"

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = { IN_STORE: "In store", RESERVED: "Reserved", IN_USE: "In use", RETIRED: "Retired" }
