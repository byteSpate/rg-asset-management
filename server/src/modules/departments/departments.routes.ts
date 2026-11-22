import { Router } from "express"
import { z } from "zod"

import { requireAuth } from "../../middleware/requireAuth"
import { requirePermission } from "../../middleware/requirePermission"
import { validate } from "../../middleware/validate"
import { createDepartment, listDepartments, updateDepartment } from "./departments.service"
import { createDepartmentSchema, listDepartmentsQuery, updateDepartmentSchema } from "./departments.validators"

const router = Router()
const idParam = z.object({ id: z.string().min(1) })

router.get("/", requireAuth, requirePermission(), validate({ query: listDepartmentsQuery }), async (req, res, next) => {
  try {
    const all = req.query.all === "1" && req.access!.permissions.has("user.manage")
    res.json({ departments: await listDepartments({ all }) })
  } catch (err) {
    next(err)
  }
})

router.post("/", requireAuth, requirePermission("user.manage"), validate({ body: createDepartmentSchema }), async (req, res, next) => {
  try {
    res.status(201).json({ department: await createDepartment(req.body, req.user!.sub) })
  } catch (err) {
    next(err)
  }
})

router.patch("/:id", requireAuth, requirePermission("user.manage"), validate({ params: idParam, body: updateDepartmentSchema }), async (req, res, next) => {
  try {
    res.json({ department: await updateDepartment(String(req.params.id), req.body, req.user!.sub) })
  } catch (err) {
    next(err)
  }
})

export default router
