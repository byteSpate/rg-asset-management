import type { NextFunction, Request, RequestHandler, Response } from "express"
import type { ZodType } from "zod"

export interface ValidateSchemas {
  body?: ZodType
  query?: ZodType
  params?: ZodType
}

export type ValidateHandler<S extends ValidateSchemas> = RequestHandler & { schemas: S }

/**
 * Parses body, query and params with zod and puts the parsed values back on
 * the request, so controllers read coerced, trimmed data and never call
 * `schema.parse` themselves. A ZodError goes to `errorHandler` (400).
 *
 * The handler carries `.schemas` so the API docs can describe each route's
 * input from the very schema that enforces it.
 *
 * Express 5 defines `req.query` as a getter, so it is redefined rather than
 * assigned.
 */
export function validate<S extends ValidateSchemas>(schemas: S): ValidateHandler<S> {
  const handler = ((req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body ?? {})
      if (schemas.query) {
        const query = schemas.query.parse(req.query)
        Object.defineProperty(req, "query", { value: query, writable: true, configurable: true })
      }
      if (schemas.params) req.params = schemas.params.parse(req.params) as Request["params"]
      next()
    } catch (err) {
      next(err)
    }
  }) as ValidateHandler<S>
  handler.schemas = schemas
  return handler
}
