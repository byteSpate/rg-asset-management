import { Router } from "express"

import { commitHandler, guideHandler, previewHandler, templateHandler } from "../../core/import/import.http"
import { importUpload } from "../../core/import/import.upload"
import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { ASSET_IMPORT_COLUMNS, assetImportSamples, commitAssetImport, previewAssetImport } from "./assets.import"
import { commitVendorImport, previewVendorImport, VENDOR_IMPORT_COLUMNS, vendorImportSamples } from "./vendors.import"

/** Mounted at /api/golive. The import.run permission is switched off after go-live week (D-19). */
const router = Router()
const can = [requireAuth, requirePermission("import.run")]

router.get("/vendors/template", ...can, templateHandler({ columns: VENDOR_IMPORT_COLUMNS, sampleRows: vendorImportSamples, baseName: "vendors" }))
router.get("/vendors/guide", ...can, guideHandler(VENDOR_IMPORT_COLUMNS))
router.post("/vendors/preview", ...can, importUpload, previewHandler(previewVendorImport))
router.post("/vendors/commit", ...can, importUpload, commitHandler((b, f, actor) => commitVendorImport(b, f, actor.sub)))

router.get("/items/template", ...can, templateHandler({ columns: ASSET_IMPORT_COLUMNS, sampleRows: assetImportSamples, baseName: "items" }))
router.get("/items/guide", ...can, guideHandler(ASSET_IMPORT_COLUMNS))
router.post("/items/preview", ...can, importUpload, previewHandler(previewAssetImport))
router.post("/items/commit", ...can, importUpload, commitHandler((b, f, actor) => commitAssetImport(b, f, actor.sub)))

export default router
