import { Router } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { createCategory, listCategories, updateCategory } from "./categories.service"
import { createCategorySchema, listCategoriesQuery, updateCategorySchema } from "./categories.validators"

const router = Router()
const idParam = z.object({ id: z.string().min(1) })

router.get("/", requireAuth, requirePermission(), validate({ query: listCategoriesQuery }), async (req, res, next) => {
  try {
    const all = req.query.all === "1" && req.access!.permissions.has("category.manage")
    res.json({ categories: await listCategories({ all }) })
  } catch (err) {
    next(err)
  }
})

router.post("/", requireAuth, requirePermission("category.manage"), validate({ body: createCategorySchema }), async (req, res, next) => {
  try {
    res.status(201).json({ category: await createCategory(req.body, req.user!.sub) })
  } catch (err) {
    next(err)
  }
})

router.patch("/:id", requireAuth, requirePermission("category.manage"), validate({ params: idParam, body: updateCategorySchema }), async (req, res, next) => {
  try {
    res.json({ category: await updateCategory(String(req.params.id), req.body, req.user!.sub) })
  } catch (err) {
    next(err)
  }
})

export default router
