# P0 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a deployable, empty-but-real shell of the Rising Group Asset Management app:
- an Express API and a Next.js client on Vercel
- login, invite and password reset
- users with ID Codes, departments, and roles plus per-user permission overrides
- settings, audit, events, in-app notifications and a mailer with redirect mode
- a PDF smoke test running on Vercel
- a "Waiting for me" home screen

Every later phase plugs into it.

**Architecture:** Two packages, `server/` and `client/`, in one git repo at
`/home/reza/byteSpate/asset-management`. Each package is its own Vercel project.
- The server is Express 5 + Prisma 7, deployed as a single zero-config Express function.
- The client is Next.js 16. It rewrites `/api/*` to the server, so the browser only talks to one
  origin.
- Infrastructure is copied from HR-MNG-V1 (read-only) and adapted, as listed in `docs/04-hrms-reuse-map.md`.

**Tech Stack:**
- Node 22
- Server: TypeScript, Express 5.2, Prisma 7.10 + `@prisma/adapter-pg`, PostgreSQL 16, zod 4,
  jsonwebtoken, bcrypt, nodemailer, cloudinary, `puppeteer-core` + `@sparticuz/chromium`,
  express-rate-limit (Postgres-backed store). No Redis, queues or `waitUntil` (D-31).
- Server tests: Vitest 4 + Supertest
- Server API docs: swagger-ui-express + OpenAPI 3.1 generated from the route table and zod schemas (D-32)
- Client: Next.js 16.4 / React 19.2, TanStack Query 5, react-hook-form + zod, base-ui + Tailwind,
  `sonner`, `cmdk`, `@number-flow/react`, `zustand`, and Base UI `Drawer` (no vaul, D-32)
- Client tests: `tsx --test`

**Spec:** `docs/01-product-design.md`, `docs/02-architecture.md`, `docs/03-decisions.md`,
`docs/04-hrms-reuse-map.md`, `docs/05-pilot-plan.md` (P0 row). HRMS source: `/home/reza/byteSpate/HR-MNG-V1` (**read-only — never edit it**, D-03).

## Global Constraints

- HR-MNG-V1 is read-only. Copy files out, then change only the copies (D-03).
- Copy each file together with its `*.test.ts`, and get the copied tests green before adapting (04 intro).
- Roles enum, exactly: `EMPLOYEE DEPT_REVIEWER IT_MANAGER IT_OFFICER PROCUREMENT STORE QC FINANCE MANAGEMENT SYS_ADMIN`.
- Permission keys, exactly the list in 02-architecture §5, including `requisition.dept_review_any`.
- `price.view` and `vendor.view` can never be granted to an EMPLOYEE (D-17).
- Time zone: store UTC. Display, and compute calendar days and yearly number series, in `Asia/Dhaka`. Date format `22 Nov 2026` (D-26).
- Number formats (D-14): `REQ-2026-0001`, `PO-2026-0001`, `GRN-2026-0001`, `RG-AST-00001`, `V-0001`, `RG-U-0001`.
- `MAIL_MODE` ∈ `live | redirect | log`. It defaults to `log` when unset. `redirect` requires `MAIL_REDIRECT_TO` (D-24).
- Every email writes an `EmailDispatch` row, whatever the mode (HRMS mailer rule).
- No background work (D-31). Emails are sent synchronously in the request, **after** the transaction commits. A failed send never fails or rolls back the action. No Redis, Upstash, queues or `waitUntil`.
- Uploads never pass through our server. The browser uploads to Cloudinary with a server-issued signature (D-30, 4.5 MB body limit). **One exception:** Excel/CSV import files go to the server through multer memory storage, with a **2 MB cap**. A 2,000-row sheet is far below that, and it stays well under Vercel's 4.5 MB.
- Vercel cron uses UTC, so 09:00 Dhaka is `0 3 * * *`. Each job is guarded by `Authorization: Bearer $CRON_SECRET`.
- Express runs as a single function: `maxDuration` 60 and `memory` 2048 apply app-wide (02 §8).
- Functions and the database are in Singapore (`sin1`).
- History tables are never deleted. In P0 this is `AuditLog`: a trigger blocks DELETE and UPDATE (D-18).
- Prisma migrations are generated non-interactively with `migrate diff`. Never run `migrate dev` (HRMS CLAUDE.md recipe).
- Normalise emails to trimmed lowercase, and ID Codes to trimmed uppercase, before validation and storage.
- Every route that takes a body or query validates it with `validate({ body?, query?, params? })` (Task 1). That same schema feeds the API docs (Task 8). There are no ad-hoc `schema.parse` calls in controllers.
- zustand holds UI state only. Data from the API lives in TanStack Query and is never copied into a store (D-32).
- Motion follows the emil-design-eng rules:
  - CSS transitions with `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`
  - UI durations ≤ 250 ms
  - `scale(0.97)` on `:active` for buttons
  - popovers use `transform-origin: var(--transform-origin)`
  - **no animation on the ⌘K command menu**
  - `prefers-reduced-motion` respected

## Review Focus

1. **A deactivated user with a live access token must be refused within 30 s.** `requirePermission`
   reads `isActive` with the permissions lookup, which is cached for 30 s. Tested in Task 4.
2. **Granting `price.view` or `vendor.view` to an EMPLOYEE must fail with 400**, through the API
   and through a role change that would leave such an override behind. Tested in Task 4 and
   Task 6.
3. **A preview or staging deploy must never email a real address.** With `MAIL_MODE=redirect`,
   `to` is replaced by `MAIL_REDIRECT_TO`, and the subject is prefixed `[to: <original>]`.
   With `MAIL_MODE` unset, nothing is sent. Tested in Task 7.
4. **Year-end numbering follows the Dhaka year.** A REQ issued at 2026-12-31T18:30Z (00:30 on
   1 Jan in Dhaka) is `REQ-2027-0001`. Tested in Task 3.
5. **The same login with different case or spaces resolves to one account.** `" Karim@Rising.com "`
   logs in as `karim@rising.com`. A duplicate idCode `rg-001` vs `RG-001` is rejected with 409.
   Tested in Task 5 and Task 6.

---

## File structure

```
asset-management/
├── .github/workflows/ci.yml
├── .gitignore
├── docker-compose.yml                 local Postgres 16 only (port 5433)
├── docs/…                             (exists)
├── server/
│   ├── package.json  tsconfig.json  tsconfig.build.json  vitest.config.ts  vitest.int.config.ts
│   ├── prisma.config.ts  vercel.json  .env.example
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/0001_init/migration.sql
│   │   └── seed.ts                    first SYS_ADMIN + departments from env
│   └── src/
│       ├── index.ts                   default-exports app; listens only when not on Vercel
│       ├── app.ts                     express app, middleware, route mounting
│       ├── config/   env.ts  prisma.ts  cors.ts
│       ├── middleware/  requireAuth.ts  requirePermission.ts  errorHandler.ts  rateLimit.ts  compress.ts
│       ├── core/
│       │   ├── clock.ts               Dhaka helpers
│       │   ├── ids.ts                 IdCounter series
│       │   ├── audit.ts               writeAudit (copied)
│       │   ├── permissions.ts         keys, role defaults, effective set (pure)
│       │   ├── permissions.service.ts cached lookup + overrides
│       │   ├── settings.ts            defaults + schemas (pure)
│       │   ├── settings.service.ts    get/set + health check
│       │   ├── mailer.ts              sendMail with MAIL_MODE (adapted)
│       │   ├── notify.ts              emitNotification (in-app rows) + sendNotificationEmails (after commit)
│       │   ├── pdf.ts                 renderPdf on Vercel (adapted)
│       │   ├── media.ts               Cloudinary config, upload signing, signed delivery URL
│       │   └── jobs.ts                job registry
│       ├── modules/
│       │   ├── health/      health.routes.ts
│       │   ├── auth/        auth.routes.ts auth.controller.ts auth.service.ts auth.utils.ts auth.types.ts auth.validators.ts auth.sessions.ts
│       │   ├── users/       users.routes.ts users.controller.ts users.service.ts users.validators.ts users.deactivation.ts
│       │   ├── departments/ departments.routes.ts departments.service.ts departments.validators.ts
│       │   ├── settings/    settings.routes.ts
│       │   ├── notifications/ notifications.routes.ts notifications.service.ts
│       │   ├── uploads/     uploads.routes.ts
│       │   ├── jobs/        jobs.routes.ts
│       │   └── dashboard/   dashboard.routes.ts dashboard.waiting.ts
│       ├── templates/  email/layout.html  pdf/letterhead.html  brand/logo.png
│       └── test/  setup.ts  db.ts (integration helper)
└── client/
    ├── package.json  next.config.ts  proxy.ts  tsconfig.json  components.json  postcss.config.mjs  eslint.config.mjs
    ├── app/
    │   ├── layout.tsx  globals.css
    │   ├── (auth)/ layout.tsx login/ forgot-password/ reset-password/ change-password/
    │   └── (app)/  layout.tsx  page.tsx (Waiting for me)  notifications/page.tsx
    │              admin/users/page.tsx  admin/users/[id]/page.tsx  admin/departments/page.tsx  admin/settings/page.tsx
    ├── components/ ds/ ui/ shell/ (app-shell.tsx nav.tsx notification-bell.tsx)  admin/
    └── lib/ api/ (client.ts auth.ts users.ts departments.ts settings.ts notifications.ts dashboard.ts types.ts)
             auth/ (session-context.tsx token-refresh.ts return-to.ts use-identity.ts use-sign-out.ts)
             nav.ts  dates.ts  permissions.ts
```

---

### Task 1: Repository and server skeleton on Vercel's Express shape

**Files:**
- Create: `.gitignore`, `docker-compose.yml`, `server/package.json`, `server/tsconfig.json`, `server/tsconfig.build.json`, `server/vitest.config.ts`, `server/vercel.json`, `server/.env.example`
- Copy then adapt from HRMS `server/src/`: `config/env.ts`, `config/cors.ts`, `middleware/errorHandler.ts`, `middleware/requireAuth.ts`, `middleware/compress.ts`, and `modules/auth/auth.utils.ts` + `modules/auth/auth.types.ts` (because `requireAuth` imports them), with their `*.test.ts`. Give `AccessTokenPayload` its final P0 shape now (Task 5 Interfaces) and drop `salesRole`. `toPublicUser` waits for Task 5.
- Create: `server/src/app.ts`, `server/src/index.ts`, `server/src/modules/health/health.routes.ts`, `server/src/test/setup.ts`, `server/src/middleware/validate.ts`
- Test: `server/src/modules/health/health.routes.test.ts`, `server/src/middleware/validate.test.ts`

**Interfaces:**
- Produces:
  - `env` (zod-parsed) with `DATABASE_URL`, `DIRECT_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
    `JWT_ACCESS_EXPIRY="15m"`, `JWT_REFRESH_EXPIRY="7d"`, `CLIENT_ORIGIN`, `APP_URL`
  - optional `SMTP_*`, `EMAIL_FROM`, `MAIL_MODE`, `MAIL_REDIRECT_TO`, `CLOUDINARY_*`, `CRON_SECRET`,
    `CHROME_EXECUTABLE_PATH`
  - `class AppError(statusCode, message, details?)`
  - `errorHandler`
  - `app: express.Express` as the default export of `src/app.ts` and of `src/index.ts`
  - `GET /api/health → 200 { ok: true }`
  - `validate(schemas: { body?: ZodType; query?: ZodType; params?: ZodType }): RequestHandler & { schemas: typeof schemas }`.
    It replaces `req.body` / `req.query` / `req.params` with the parsed values, and a ZodError becomes the HRMS 400 shape through `errorHandler`. The returned handler carries `.schemas`, so the docs generator (Task 8) can find them.

- [ ] **Step 1: `git init` at `/home/reza/byteSpate/asset-management`, default branch `main`. Write `.gitignore` (node_modules, .env*, !.env.example, dist, .next, .vercel, `server/src/generated`). `docs/` *is* committed. Unlike HRMS, nothing under it is ignored.**
- [ ] **Step 2: Write `docker-compose.yml`: one `postgres:16` service, `POSTGRES_PASSWORD=postgres`, port `5433:5432`, with a volume. Write `server/package.json` with HRMS's server dependency versions, minus puppeteer, multer and node-cron, plus `puppeteer-core` and `@sparticuz/chromium`.**
  - Scripts:
    - `dev: tsx watch src/index.ts`
    - `build: prisma generate && tsc -p tsconfig.build.json && npm run copy:templates` (HRMS copy script)
    - `typecheck: tsc --noEmit`
    - `test: tsc --noEmit && vitest run`
    - `test:int: vitest run -c vitest.int.config.ts`
    - `prisma:generate`
    - `seed: tsx prisma/seed.ts`
- [ ] **Step 3: Copy the HRMS files listed above with their tests. Remove from `env.ts` every variable not named in Interfaces. Run `cd server && npm install && npx vitest run src/config src/middleware`. Expected: the copied tests PASS, after deleting test cases for removed env keys only.**
- [ ] **Step 4: Write the failing test `health.routes.test.ts`.**

```ts
it("GET /api/health returns ok", async () => {
  const res = await request(app).get("/api/health")
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ ok: true })
})
it("unknown /api route returns 404 JSON", async () => {
  const res = await request(app).get("/api/nope")
  expect(res.status).toBe(404)
  expect(res.body.error).toBeTypeOf("string")
})
// validate.test.ts
it("validate replaces req.body with parsed output (coercion applied)", async () => {})
it("validate returns 400 with field issues for a bad body", async () => {})
it("validate exposes .schemas on the handler", () => {
  expect(validate({ body: z.object({ a: z.string() }) }).schemas.body).toBeDefined()
})
```
- [ ] **Step 5: Run `npx vitest run src/modules/health`. Expected: FAIL (module not found).**
- [ ] **Step 6: Implement `src/app.ts`, mounting helmet, cors(CLIENT_ORIGIN), cookie-parser, express.json({limit:"1mb"}), compress, `/api/health`, a 404 JSON handler and `errorHandler`. Then `src/index.ts`: `export default app`, and call `app.listen(process.env.PORT ?? 4000)` only when `!process.env.VERCEL`.**
- [ ] **Step 7: Write `server/vercel.json`.**

```json
{ "$schema": "https://openapi.vercel.sh/vercel.json",
  "regions": ["sin1"],
  "functions": { "src/index.ts": { "maxDuration": 60, "memory": 2048 } },
  "git": { "deploymentEnabled": { "main": false } },
  "crons": [] }
```
  (Production deploys come from CI after migrations, Task 11. Previews still deploy from git.)
- [ ] **Step 8: Run `npm test`. Expected: typecheck clean, all PASS.**
- [ ] **Step 9: Commit: `git add -A && git commit -m "chore: server skeleton on Vercel Express shape"`.**

---

### Task 2: Prisma schema for P0, first migration, AuditLog no-delete trigger, seed

**Files:**
- Create: `server/prisma.config.ts` (copy the HRMS shape, using `DIRECT_URL` for migrations), `server/prisma/schema.prisma`, `server/prisma/migrations/0001_init/migration.sql`, `server/prisma/seed.ts`, `server/src/config/prisma.ts` (copy from HRMS: adapter-pg singleton, runtime `DATABASE_URL`)
- Create: `server/vitest.int.config.ts`, `server/src/test/db.ts`
- Test: `server/prisma/schema.int.test.ts`

**Interfaces:**
- Produces these Prisma models. The fields are as in `docs/02-architecture.md` §3 "People" and "Shared", plus the changes below.
  - `User`: also `lastLoginAt DateTime?` and `inviteSentAt DateTime?`.
  - `UserPermission`: `@@id([userId, key])`.
  - `Department`.
  - `RefreshToken` and `PasswordResetToken`: copy the HRMS fields.
  - `AuditLog`: copy the HRMS fields `entity, entityId, action, changedBy, before, after, note, createdAt`.
  - `Notification`: `id, userId, kind, title, body?, link?, entity?, entityId?, readAt?, createdAt`, `@@index([userId, readAt, createdAt])`.
  - `EmailDispatch`: copy the HRMS fields.
  - `IdCounter`.
  - `Setting`.
  - `RateLimitBucket { key String @id; windowStart DateTime; count Int }` (used by Task 5).
  - `enum Role` (Global Constraints).
  - The HRMS `Event` model is **not** brought over in P0. `AuditLog` (who did what) plus `Notification` (who is told) cover P0. If the requisition timeline in P1 needs a feed, it reads `RequisitionStageEntry`.
- `src/test/db.ts`: `resetDb(): Promise<void>` truncates every table except `_prisma_migrations`, using `TRUNCATE … RESTART IDENTITY CASCADE` and the `session_replication_role = replica` session flag, so the AuditLog trigger doesn't block test cleanup.

- [ ] **Step 1: Write the schema. Generate the migration without prompting: `npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script --output prisma/migrations/0001_init/migration.sql`.**
- [ ] **Step 2: Append hand-written SQL to `0001_init/migration.sql`.**

```sql
CREATE OR REPLACE FUNCTION forbid_history_change() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'history rows in % cannot be %', TG_TABLE_NAME, lower(TG_OP); END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "AuditLog_no_update_delete" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
```
  Later phases reuse `forbid_history_change()` for their own history tables.
- [ ] **Step 3: Write the failing integration tests in `schema.int.test.ts`. They run against `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/assets_test`.**

```ts
it("refuses to delete an AuditLog row", async () => {
  const row = await prisma.auditLog.create({ data: { entity: "USER", entityId: "x", action: "CREATE" } })
  await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/cannot be delete/)
})
it("refuses to update an AuditLog row", async () => { /* same with update → /cannot be update/ */ })
it("rejects a second user with the same idCode", async () => { /* create twice → P2002 */ })
```
- [ ] **Step 4: Run `docker compose up -d && cd server && npx prisma migrate deploy && npm run test:int`. Expected: FAIL before the trigger SQL is appended, then PASS.**
  The int config's `globalSetup` runs `prisma migrate deploy` against the test DB. `beforeEach` calls `resetDb()`.
- [ ] **Step 5: Implement `prisma/seed.ts`.** Idempotent upserts:
  - departments from `SEED_DEPARTMENTS` (`"IT:Information Technology,HR:Human Resources"`)
  - one SYS_ADMIN from `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, `SEED_ADMIN_ID_CODE`, with a temporary password printed once and `mustChangePassword: true`
- [ ] **Step 6: Run `npm run seed` twice. Expected: the second run creates nothing new and prints "admin exists".**
- [ ] **Step 7: Commit: `git commit -am "feat(db): P0 schema, init migration, audit trigger, seed"` (stage new files too).**

---

### Task 3: Clock, number series, settings

**Files:**
- Create: `server/src/core/clock.ts`, `server/src/core/ids.ts`, `server/src/core/settings.ts`, `server/src/core/settings.service.ts`, `server/src/core/audit.ts` (copy HRMS `utils/audit.ts` + test, with `AuditEntity` reduced to `"USER" | "DEPARTMENT" | "USER_PERMISSION" | "SETTING"` and `AuditAction` to `"CREATE" | "UPDATE" | "DEACTIVATE" | "REACTIVATE" | "GRANT" | "REVOKE" | "CLEAR"`)
- Create: `server/src/modules/settings/settings.routes.ts`
- Test: `clock.test.ts`, `ids.test.ts`, `settings.test.ts`, `settings.routes.test.ts`

**Interfaces:**
- Produces:
  - `DHAKA_TZ = "Asia/Dhaka"`
  - `dhakaYear(d: Date): number`
  - `dhakaDateKey(d: Date): string` (format `YYYY-MM-DD`)
  - `type IdSeries = "REQ" | "PO" | "GRN" | "AST" | "VEN" | "USR"`
  - `nextNumber(tx: Prisma.TransactionClient, series: IdSeries, now = new Date()): Promise<string>`
  - `SETTING_DEFAULTS` and `SETTING_SCHEMAS` (zod), keyed by `SettingKey`:
    - `warranty.reminderDays: [30, 7]`
    - `warranty.recipientRoles: ["IT_MANAGER","IT_OFFICER"]`
    - `tracking.stuckDays: 3`
    - `format.assetTagPrefix: "RG-AST"`
    - `format.userCodePrefix: "RG-U"`
  - `getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>>`
  - `getAllSettings(): Promise<Record<SettingKey, unknown>>`
  - `setSetting(key, value, actorId): Promise<void>`, which validates and audits as `SETTING`/`UPDATE`
  - Routes: `GET /api/settings` and `PUT /api/settings/:key`, both guarded by `requirePermission("settings.manage")` (the guard is wired in Task 4; until then, mount the routes without it and add the guard in Task 4 Step 5)

- [ ] **Step 1: Write the failing tests.**

```ts
expect(dhakaYear(new Date("2026-12-31T18:30:00Z"))).toBe(2027)
expect(dhakaYear(new Date("2026-12-31T17:59:00Z"))).toBe(2026)
// ids.test.ts with a fake tx whose idCounter.upsert returns {value: n}:
expect(await nextNumber(tx, "REQ", new Date("2026-12-31T18:30:00Z"))).toBe("REQ-2027-0001")
expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "REQ-2027" } }))
expect(await nextNumber(tx, "AST")).toBe("RG-AST-00001")   // prefix from settings, 5 digits, no year
expect(await nextNumber(tx, "VEN")).toBe("V-0001")
expect(await nextNumber(tx, "USR")).toBe("RG-U-0001")
expect(await nextNumber(tx, "PO", new Date("2026-06-01T00:00:00Z"))).toBe("PO-2026-0001")
// settings.test.ts
expect(SETTING_SCHEMAS["tracking.stuckDays"].safeParse(0).success).toBe(false)   // min 1
expect(SETTING_SCHEMAS["warranty.reminderDays"].safeParse([30, 7]).success).toBe(true)
expect(SETTING_SCHEMAS["warranty.reminderDays"].safeParse([]).success).toBe(false)
```
  Route test (service mocked): `PUT /api/settings/tracking.stuckDays {value: 0}` → 400. An unknown key → 404.
- [ ] **Step 2: Run `npx vitest run src/core src/modules/settings`. Expected: FAIL.**
- [ ] **Step 3: Implement them.**
  - `nextNumber` follows the HRMS `supplierPayment.number.ts` upsert-increment, with these keys:
    - REQ/PO/GRN: `${series}-${dhakaYear}`, formatted `${series}-${year}-${pad4}`
    - AST: key `AST`, formatted `${assetTagPrefix}-${pad5}`
    - VEN: key `VEN`, formatted `V-${pad4}`
    - USR: key `USR`, formatted `${userCodePrefix}-${pad4}`
  - Prefixes are read through `getSetting` using the same `tx`.
  - `getSetting` returns the stored value parsed by its schema, or the default.
- [ ] **Step 4: Run the same command. Expected: PASS.**
- [ ] **Step 5: Commit: `feat(core): Dhaka clock, number series, settings`.**

---

### Task 4: Permissions model and `requirePermission`

**Files:**
- Create: `server/src/core/permissions.ts`, `server/src/core/permissions.service.ts`, `server/src/middleware/requirePermission.ts`
- Test: `permissions.test.ts`, `permissions.service.test.ts`, `requirePermission.test.ts`

**Interfaces:**
- Consumes: `prisma`, `AppError`, `writeAudit`.
- Produces:
  - `PERMISSION_KEYS` (readonly tuple, the 02 §5 list) and `type PermissionKey`
  - `ROLE_DEFAULTS: Record<Role, readonly PermissionKey[]>` (table below)
  - `NEVER_FOR_EMPLOYEE = ["price.view", "vendor.view"] as const`
  - `STAGE_CRITICAL_KEYS = ["requisition.it_decide","quotation.approve","po.approve","receiving.manage","qc.inspect","assignment.manage"] as const`
  - `effectivePermissions(role: Role, overrides: {key: PermissionKey; granted: boolean}[]): Set<PermissionKey>`
    computes role defaults ∪ granted − revoked, and always strips `NEVER_FOR_EMPLOYEE` when `role === "EMPLOYEE"`
  - `type Access = { isActive: boolean; role: Role; departmentId: string; permissions: Set<PermissionKey> }`
  - `getAccess(userId): Promise<Access>`, cached 30 s per instance
  - `invalidateAccess(userId): void`
  - `setOverride(userId, key, granted: boolean | null, actorId): Promise<void>`, where null means clear.
    It throws `AppError(400, "This permission can't be given to an Employee")` for an EMPLOYEE with `NEVER_FOR_EMPLOYEE` + `granted=true`, and audits GRANT/REVOKE/CLEAR.
  - `holdersOf(key: PermissionKey, opts?: { departmentId?: string; excludeUserId?: string }): Promise<string[]>`, returning the active user ids whose effective set contains the key
  - `requirePermission(...anyOf: PermissionKey[])`: 401 without `req.user`, 401 with "Account deactivated" when `!isActive`, 403 "You don't have access to this" when none match. It sets `req.access`. Called with no keys, it only checks `isActive`.

Role defaults (every role except SYS_ADMIN also has `requisition.create` and `requisition.view_own`):

| Role | Extra keys |
|---|---|
| EMPLOYEE | — |
| DEPT_REVIEWER | requisition.dept_review |
| IT_MANAGER | requisition.it_decide, requisition.view_all, quotation.approve, po.approve, asset.view_all, asset.manage, asset.retire, asset.useful_life, vendor.view, vendor.manage, category.manage, price.view, report.view, report.purchase |
| IT_OFFICER | assignment.manage, asset.view_all, asset.manage |
| PROCUREMENT | quotation.manage, po.manage, vendor.view, price.view, report.view, report.purchase |
| STORE | receiving.manage, asset.view_all, vendor.view, price.view |
| QC | qc.inspect, asset.view_all |
| FINANCE | asset.view_all, report.view |
| MANAGEMENT | requisition.view_all, asset.view_all, vendor.view, price.view, report.view, report.purchase |
| SYS_ADMIN | user.manage, settings.manage, import.run, category.manage, requisition.view_all, asset.view_all, vendor.view, price.view, report.view, report.purchase |

- [ ] **Step 1: Write the failing tests.**

```ts
expect(effectivePermissions("EMPLOYEE", [{ key: "price.view", granted: true }]).has("price.view")).toBe(false)
expect(effectivePermissions("FINANCE", [{ key: "price.view", granted: true }]).has("price.view")).toBe(true)
expect(effectivePermissions("IT_MANAGER", [{ key: "po.approve", granted: false }]).has("po.approve")).toBe(false)
expect(effectivePermissions("SYS_ADMIN", []).has("requisition.create")).toBe(false)
for (const role of Object.keys(ROLE_DEFAULTS)) for (const k of ROLE_DEFAULTS[role]) expect(PERMISSION_KEYS).toContain(k)
// service (prisma mocked):
await expect(setOverride("emp1", "price.view", true, "admin")).rejects.toMatchObject({ statusCode: 400 })
// middleware: a user whose getAccess returns isActive:false → 401 {error:"Account deactivated"}
// cache: two getAccess calls within 30s → one prisma.user.findUnique; after invalidateAccess → two
// (Review Focus 1) with vi.useFakeTimers: deactivate in DB mock, advance 30_001 ms → next request 401
```
- [ ] **Step 2: Run `npx vitest run src/core/permissions* src/middleware/requirePermission*`. Expected: FAIL.**
- [ ] **Step 3: Implement it. The shape follows HRMS `middleware/requireSalesPermission.ts`: cached lookup, `AppError`, `next(err)`. The cache is a `Map<userId, {value, expiresAt}>`.**
- [ ] **Step 4: Run it. Expected: PASS.**
- [ ] **Step 5: Add `requirePermission("settings.manage")` to the Task 3 settings routes, plus a route test: a user without the permission gets 403.**
- [ ] **Step 6: Run `npm test`. Expected: PASS.**
- [ ] **Step 7: Commit: `feat(core): permission keys, role defaults, overrides, requirePermission`.**

---

### Task 5: Auth — login, refresh, logout, reset, change password, `/me`, rate limit

**Files:**
- Copy then adapt from HRMS `server/src/modules/auth/` (`auth.utils.ts` and `auth.types.ts` already arrived in Task 1; add `toPublicUser` now): `auth.service.ts`, `auth.validators.ts`, `auth.controller.ts`, `auth.routes.ts`, `auth.sessions.ts`, with tests. Remove `loginStaff`, Employee, salesRole and email-change.
- Create: `server/src/middleware/rateLimit.ts` (replaces HRMS `authRateLimit.ts`)
- Test: the adapted copies, plus `rateLimit.test.ts`

**Interfaces:**
- Consumes: `getAccess`, `invalidateAccess` (Task 4), `sendMail` (Task 7, so mock it here), `writeAudit`.
- Produces:
  - `AccessTokenPayload { sub: string; role: Role; departmentId: string; email: string; mustChangePassword: boolean }`
  - `PublicUser { id, idCode, fullName, email, role, departmentId, departmentName, isActive, mustChangePassword }`
  - `login(email, password, ctx): Promise<SessionResult>`
  - `refresh(raw, ctx)`
  - `logout(raw)`
  - `requestPasswordReset(email)` (always resolves; no account enumeration)
  - `resetPassword(rawToken, newPassword)`
  - `changePassword(userId, current, next)`
  - `revokeAllUserTokens(userId)`
- Routes under `/api/auth`:
  - `POST /login`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `POST /change-password` (auth)
  - `GET /me` (auth) → `{ user: PublicUser, permissions: PermissionKey[] }`
  - `GET /sessions`, `DELETE /sessions/:id`
- Refresh cookie: `refreshToken`, httpOnly, `SameSite=Lax`, `Secure` when `NODE_ENV=production`, `Path=/api/auth`.
- `loginLimiter`: 10 attempts per 15 minutes, keyed by `ip + normalised email`. Over the limit → 429 `{ error: "Too many attempts. Try again in a few minutes." }`.
- `PostgresRateStore implements express-rate-limit's Store`. `increment(key)` runs this single statement:
  `INSERT INTO "RateLimitBucket"(key, "windowStart", count) VALUES ($1, now(), 1) ON CONFLICT (key) DO UPDATE SET count = CASE WHEN "RateLimitBucket"."windowStart" < now() - interval '15 minutes' THEN 1 ELSE "RateLimitBucket".count + 1 END, "windowStart" = CASE WHEN "RateLimitBucket"."windowStart" < now() - interval '15 minutes' THEN now() ELSE "RateLimitBucket"."windowStart" END RETURNING count, "windowStart"`.
  `resetKey(key)` deletes the row. A successful login resets the key.

- [ ] **Step 1: Copy the files and tests. Delete the tests for removed functions. Adapt the fixtures to the new `PublicUser`. Run them and record which ones fail because of the reshaping.**
- [ ] **Step 2: Add the failing tests.**

```ts
// Review Focus 5
it("normalises the email before lookup", async () => {
  await login(" Karim@Rising.com ", "pw")
  expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: "karim@rising.com" } })
})
it("refuses a deactivated user with the same message as a wrong password", async () => {
  /* isActive:false → AppError 401 "Email or password is incorrect" */
})
it("sets the refresh cookie on /api/auth with SameSite=Lax and HttpOnly", async () => {
  const c = res.headers["set-cookie"][0]
  expect(c).toMatch(/Path=\/api\/auth/); expect(c).toMatch(/HttpOnly/); expect(c).toMatch(/SameSite=Lax/)
})
it("GET /me returns effective permissions", async () => { /* getAccess mocked → body.permissions sorted array */ })
it("records lastLoginAt on success", async () => {})
// rateLimit.int.test.ts (real Postgres): the 11th call within the window → 429; a different email from the same ip is counted separately;
// two parallel increments from separate Prisma clients both count (no lost update); a window older than 15 min restarts at 1
```
- [ ] **Step 3: Run `npx vitest run src/modules/auth src/middleware/rateLimit`. Expected: the new tests FAIL.**
- [ ] **Step 4: Adapt the service and controller until the suite passes. `changePassword` and `resetPassword` call `revokeAllUserTokens`, except for the session making the change. HRMS behaviour for this lives in `auth.service.ts:287-340`; keep it.**
- [ ] **Step 5: Run `npm test`. Expected: PASS.**
- [ ] **Step 6: Commit: `feat(auth): email login, refresh rotation, reset, /me with permissions, shared rate limit`.**

---

### Task 6: Users and departments — ID Codes, invites, overrides, deactivation guard, staff Excel import

**Files:**
- Create: `server/src/modules/departments/{departments.routes.ts, departments.service.ts, departments.validators.ts}`, `server/src/modules/users/{users.routes.ts, users.controller.ts, users.service.ts, users.validators.ts, users.deactivation.ts, users.import.ts}`. Adapt from HRMS `modules/auth/user.service.ts`, `auth.invite.ts` and `modules/department/*`.
- Copy: HRMS `server/src/utils/import/*` → `server/src/core/import/*`, with all its tests and `import.testkit.ts`. Its `commitHandler` actor type becomes `AccessTokenPayload` from Task 1.
- Test: `departments.service.test.ts`, `users.service.test.ts`, `users.deactivation.test.ts`, `users.routes.test.ts`, `users.import.test.ts`, `users.int.test.ts`

**Interfaces:**
- Consumes: `nextNumber(tx,"USR")`, `setOverride`, `holdersOf`, `STAGE_CRITICAL_KEYS`, `invalidateAccess`, `revokeAllUserTokens`, `sendMail`, `writeAudit`, `emitNotification` (Task 7, so mock it here).
- Produces:
  - Department routes: `GET /api/departments` (any authenticated user, active only unless `?all=1` with `user.manage`); `POST` and `PATCH /api/departments/:id` (`user.manage`), with body `{ code: /^[A-Z0-9-]{2,12}$/, name: 1-80, isActive? }`.
  - `createUser(input: { fullName; email; idCode?; role; departmentId; phone?; designation? }, actorId): Promise<UserAccount>`.
    It normalises the inputs, generates the idCode when it's blank, and creates a temporary password with `mustChangePassword: true`. It emails `CREDENTIALS` with `APP_URL/login` after commit. Duplicate email or idCode → 409 with a field name.
  - `updateUser(id, patch, actorId)`. A role change to EMPLOYEE deletes any `NEVER_FOR_EMPLOYEE` grant overrides in the same transaction and audits them (Review Focus 2). It calls `invalidateAccess`.
  - `resendInvite(id, actorId)`: copy the HRMS 60 s cooldown.
  - `deactivationBlockers(userId): Promise<{ key: PermissionKey; departmentId?: string }[]>`.
    It returns a blocker for each `STAGE_CRITICAL_KEYS` key where the user is the only active holder. It also returns a blocker `{ key: "requisition.dept_review", departmentId }` for a department where the user is the only `requisition.dept_review` holder and `holdersOf("requisition.dept_review_any")` excluding them is empty.
  - `registerDeactivationHook(fn: (tx: Prisma.TransactionClient, userId: string, actorId: string) => Promise<void>): void`. P0 registers none; P4 adds the auto-return here.
  - `deactivateUser(id, actorId)`:
    - acting on yourself → 400 "You can't deactivate your own account"
    - blockers present → 409 `{ error, blockers }`
    - otherwise, in one transaction: set `isActive=false`, `deactivatedAt`, `deactivatedBy`; run the hooks; write the audit row
    - after the transaction: `revokeAllUserTokens` and `invalidateAccess`
  - `reactivateUser(id, actorId)`.
  - **Staff Excel import (D-16)** in `users.import.ts`, as an `ImportSpec<UserImportRow>` on the copied kernel (`runPreview` / `runCommit`, `MAX_IMPORT_ROWS = 2000`):
    - `USER_IMPORT_COLUMNS` with headers:
      - `ID Code` (optional, normalised upper-case)
      - `Full name` (required)
      - `Email` (required, normalised lower-case)
      - `Role` (required; one of the 10 enum values, or its label, e.g. "IT Manager")
      - `Department` (required; matches an existing department `code` or `name`, case-insensitive, and never creates one)
      - `Phone` (optional)
      - `Designation` (optional)
    - `validateAll` reports these issues against the right rows:
      - duplicate emails or ID Codes within the file
      - emails or ID Codes that already exist in the DB
      - unknown departments
    - Commit runs in one transaction. It creates every user exactly as `createUser` does, but **sends no email** (it sets `inviteSentAt = null`).
    - `sendPendingInvites(actorId, limit = 25): Promise<{ sent: number; remaining: number }>` emails up to 25 not-yet-invited users per request and sets `inviteSentAt`. The admin screen calls it in a loop until `remaining = 0`. No background job is involved (D-31), and each request stays well under 60 s.
    - Add `inviteSentAt DateTime?` to `User` (Task 2 schema). `createUser` sets it when its invite is sent.
    - Routes (`user.manage`):
      - `GET /api/users/import/template` (xlsx with sample rows)
      - `GET /api/users/import/guide`
      - `POST /api/users/import/preview` (multipart `file`, 2 MB cap)
      - `POST /api/users/import/commit`
      - `POST /api/users/invites/send-pending`
  - User routes (all `user.manage`): `GET /api/users?q=&departmentId=&role=&active=`, `POST /api/users`, `GET /api/users/:id` (includes `overrides` and `effective`), `PATCH /api/users/:id`, `POST /api/users/:id/deactivate`, `POST /api/users/:id/reactivate`, `POST /api/users/:id/resend-invite`, `PUT /api/users/:id/permissions/:key` with body `{ granted: boolean | null }`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("generates RG-U-0001 when idCode is blank", async () => {})
it("stores idCode trimmed and upper-cased", async () => { /* " rg-001 " → "RG-001" */ })
it("rejects idCode that differs only by case (409, field idCode)", async () => {})          // Review Focus 5 (int test)
it("blocks deactivating the only IT Manager", async () => {
  await expect(deactivateUser("itm1", "admin")).rejects.toMatchObject({ statusCode: 409, details: { blockers: [{ key: "requisition.it_decide" }] } })
})
it("blocks deactivating the last reviewer of a department with no HR fallback", async () => {})
it("allows it when another active user holds requisition.dept_review_any", async () => {})
it("runs registered hooks inside the transaction and revokes tokens after", async () => {})
it("changing a FINANCE user with price.view grant to EMPLOYEE removes the grant", async () => {})  // Review Focus 2
it("PUT permissions price.view granted:true on an EMPLOYEE → 400", async () => {})                 // Review Focus 2
it("non-admin calling GET /api/users → 403", async () => {})
// users.import.test.ts
it("preview flags a duplicate email inside the file on both rows", async () => {})
it("preview flags an email that already exists in the DB", async () => {})
it("preview flags an unknown department and never creates one", async () => {})
it("accepts Role by label ('IT Manager') or enum ('IT_MANAGER')", async () => {})
it("commit creates all rows or none (one bad row → nothing created)", async () => {})
it("commit sends no email; sendPendingInvites sends 25 and reports remaining", async () => {})
it("a 3 MB file is rejected with 413 before parsing", async () => {})
```
- [ ] **Step 2: Run `npx vitest run src/modules/users src/modules/departments` and `npm run test:int`. Expected: FAIL.**
- [ ] **Step 3: Implement it. `holdersOf` loads active users with their overrides and filters them with `effectivePermissions`. At pilot scale (hundreds of users) a full scan is fine.**
- [ ] **Step 4: Run both commands. Expected: PASS.**
- [ ] **Step 5: Commit: `feat(users): departments, ID codes, invites, permission overrides, deactivation guard, staff Excel import`.**

---

### Task 7: Mailer with redirect mode, background sends, in-app notifications

**Files:**
- Copy then adapt from HRMS: `utils/mailer.ts` → `core/mailer.ts` (+test), and `templates/email.ts` → `core/email-template.ts` (+test), with Rising branding and `templates/brand/logo.png` as a placeholder until the client sends their logo.
- Create: `server/src/core/notify.ts`, `server/src/modules/notifications/{notifications.routes.ts, notifications.service.ts}`
- Test: `mailer.test.ts`, `notify.test.ts`, `notifications.routes.test.ts`

**Interfaces:**
- Produces:
  - `type DispatchKind = "CREDENTIALS" | "PASSWORD_RESET" | "PASSWORD_CHANGED" | "NOTIFICATION"`. Later phases extend it (e.g. `"PURCHASE_ORDER"`).
  - `sendMail(d: Dispatch): Promise<{ status: "SENT" | "LOGGED" | "FAILED"; dispatchId: string }>`. The `Dispatch` shape is HRMS's. Modes:
    - `MAIL_MODE=log`, or unset → no SMTP; status `LOGGED`.
    - `redirect` → to = `MAIL_REDIRECT_TO`, subject = `[to: ${original}] ${subject}`.
    - `live` → the real recipient.
    - Every mode writes `EmailDispatch` with the original `to`. A failure is recorded and returned, not thrown.
  - `type NotificationInput = { userIds: string[]; kind: string; title: string; body?: string; link?: string; entity?: string; entityId?: string }`.
  - `emitNotification(tx, input: NotificationInput): Promise<NotificationInput>` creates one `Notification` row per user inside `tx`, and returns the input so the caller can email it.
  - `sendNotificationEmails(input: NotificationInput): Promise<void>`. The caller awaits it **after** the transaction resolves. It looks up the active recipients' emails and sends each a `NOTIFICATION` email via `Promise.allSettled(sendMail…)` (titles and links only, never prices). It never throws.
  - Service pattern for every later phase:

```ts
const note = await prisma.$transaction(async (tx) => { /* change */ return emitNotification(tx, {...}) })
await sendNotificationEmails(note)
```
  - Routes (authenticated, own rows only): `GET /api/notifications?unread=1&limit=50` (max 200), `GET /api/notifications/unread-count` → `{ count }`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`.

- [ ] **Step 1: Copy the mailer and its tests, then write the failing tests.**

```ts
// Review Focus 3
it("redirect mode sends to MAIL_REDIRECT_TO and tags the subject", async () => {
  env.MAIL_MODE = "redirect"; env.MAIL_REDIRECT_TO = "qa@bytespate.test"
  await sendMail({ to: "vendor@real.com", subject: "PO", kind: "NOTIFICATION", text: "", html: "" })
  expect(transport.sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: "qa@bytespate.test", subject: "[to: vendor@real.com] PO" }))
  expect(prisma.emailDispatch.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ to: "vendor@real.com" }) }))
})
it("unset MAIL_MODE never opens SMTP", async () => {})
it("env refuses MAIL_MODE=redirect without MAIL_REDIRECT_TO", () => {})
it("sendNotificationEmails resolves even when every send fails, and records FAILED dispatches", async () => {})
it("a rolled-back transaction sends no email (sendNotificationEmails is never reached)", async () => {})
it("a GET /api/notifications for another user's id returns only own rows", async () => {})
it("POST /:id/read on someone else's notification → 404", async () => {})
```
- [ ] **Step 2: Run `npx vitest run src/core/mailer* src/core/notify* src/modules/notifications`. Expected: FAIL.**
- [ ] **Step 3: Implement it. Add an env refinement: `MAIL_MODE === "redirect"` requires `MAIL_REDIRECT_TO`, and `live` requires `SMTP_HOST` + `EMAIL_FROM`.**
- [ ] **Step 4: Wire it in. The Task 5 password-reset and changed emails, and the Task 6 invite email, now `await sendMail(…)` after their transaction commits. Remove their mocks of the mailer module from the route tests.**
- [ ] **Step 5: Run `npm test`. Expected: PASS.**
- [ ] **Step 6: Commit: `feat(core): mail modes, after-commit email sends, in-app notifications`.**

---

### Task 8: PDF on Vercel, Cloudinary upload signing, cron job route, API docs

**Files:**
- Copy then adapt: HRMS `utils/pdf.ts` → `core/pdf.ts` (+test), and HRMS `modules/media/media.provider.ts` + the signed-URL part of `media.service.ts` → `core/media.ts` (+tests)
- Copy then adapt: HRMS `server/src/apiDocs/{index.ts, openapi.ts}` (+tests) → `server/src/apiDocs/`. Mount it in `app.ts`.
- Create: `server/src/templates/pdf/letterhead.html`, `server/src/modules/uploads/uploads.routes.ts`, `server/src/core/jobs.ts`, `server/src/modules/jobs/jobs.routes.ts`; add a `/api/health/pdf` route to `health.routes.ts`
- Modify: `server/vercel.json` (crons)
- Test: `pdf.test.ts`, `media.test.ts`, `uploads.routes.test.ts`, `jobs.routes.test.ts`

**Interfaces:**
- Produces:
  - `renderPdf(html: string, options?: PDFOptions): Promise<Buffer>`.
    On Vercel, the browser comes from `chromium.executablePath()` with `chromium.args`. Locally it comes from `CHROME_EXECUTABLE_PATH`.
    There is one browser per instance, reused, with concurrency 2 (the HRMS limiter). There are no signal handlers.
  - `renderLetterhead(title: string, bodyHtml: string): string` returns the HTML with the logo, the "Rising Group" header and the footer.
  - `GET /api/health/pdf` (`settings.manage`) → `application/pdf`, a letterhead page titled "PDF check" showing the generated time in Dhaka.
  - `type AttachmentKind = "PHOTO" | "INVOICE" | "QUOTATION" | "PO_PDF" | "CONDITION_OUT" | "CONDITION_IN" | "QC_PHOTO" | "LETTER_PDF"` (04 map + letter).
  - `signUpload(kind: AttachmentKind, ownerId: string): { cloudName; apiKey; timestamp; signature; folder: string; publicId: string; resourceType: "image" | "raw" }`.
    The folder is `rg-assets/${kind.toLowerCase()}/${ownerId}`, the publicId is a uuid, and the signature is `cloudinary.utils.api_sign_request`. Upload type is `authenticated`, as in HRMS.
  - `signedDeliveryUrl(publicId: string, ttlSeconds = 300): string`, copied from HRMS `signedDocumentUrl`.
  - `POST /api/uploads/sign`, body `{ kind, ownerId }`, any authenticated user. Owner checks are added by each later phase's attachment record step (D-21). Cloudinary not configured → 503.
  - `registerJob(name: string, run: () => Promise<{ summary: string }>): void`.
  - `GET /api/jobs/:name`: missing or wrong `Authorization: Bearer ${CRON_SECRET}` → 401, unknown → 404, otherwise 200 `{ name, summary, ms }`.
  - Job `heartbeat` writes Setting `jobs.lastHeartbeat` = ISO time. Add the key to `SETTING_DEFAULTS` as `null`, with an internal schema that isn't editable through PUT.
  - `vercel.json` crons: `[{ "path": "/api/jobs/heartbeat", "schedule": "0 3 * * *" }]`.
  - API docs:
    - `GET /api/docs` (Swagger UI) and `GET /api/docs/openapi.json`, enabled unless `NODE_ENV=production`, or in production when `API_DOCS=on` (HRMS `apiDocsEnabled`). Add `API_DOCS` to env.
    - `buildOpenApi(app)` walks the route table as HRMS does. Per operation it emits:
      - `security: bearer` when `requireAuth` is present
      - an `x-permissions` list taken from `requirePermission(...)` (the handler carries `.permissions`, set in Task 4)
      - `requestBody` / `parameters` from `validate(...).schemas` via `z.toJSONSchema(schema, { target: "openapi-3.0" })`
    - Servers come from `APP_URL` plus `http://localhost:4000`.
    - The docs routes run the same code on Vercel. `swagger-ui-dist` assets must be traced into the function, so check `/api/docs` on the preview deploy in Task 11.
  - Task 4 follow-up: `requirePermission` attaches `.permissions = anyOf` to the returned handler (the HRMS `requireRole` `.roles` pattern).

- [ ] **Step 1: Write the failing tests.**

```ts
it("signUpload returns a signature that verifies with the API secret", () => {
  const s = signUpload("INVOICE", "grn1")
  expect(s.folder).toBe("rg-assets/invoice/grn1")
  expect(cloudinary.utils.api_sign_request({ timestamp: s.timestamp, folder: s.folder, public_id: s.publicId, type: "authenticated" }, SECRET)).toBe(s.signature)
})
it("jobs route rejects a missing or wrong bearer", async () => { /* 401 both */ })
it("heartbeat job writes jobs.lastHeartbeat", async () => {})
it("health/pdf requires settings.manage", async () => { /* 403 for EMPLOYEE */ })
// apiDocs
it("openapi.json lists every mounted route exactly once", async () => {})
it("POST /api/users documents its body from the zod schema (email, fullName, role…)", async () => {})
it("PUT /api/settings/:key carries x-permissions: ['settings.manage']", async () => {})
it("docs are 404 in production without API_DOCS=on", async () => {})
// pdf.test.ts: puppeteer-core mocked → launch called once for two renders; on VERCEL=1 uses chromium.executablePath
```
- [ ] **Step 2: Run `npx vitest run src/core/pdf* src/core/media* src/modules/uploads src/modules/jobs src/modules/health`. Expected: FAIL.**
- [ ] **Step 3: Implement them.**
- [ ] **Step 4: Run it. Expected: PASS.**
- [ ] **Step 5: Manual local check: `CHROME_EXECUTABLE_PATH=$(which chromium || which google-chrome) npm run dev`, log in as the seed admin, then `curl -H "Authorization: Bearer <token>" localhost:4000/api/health/pdf -o /tmp/check.pdf`. Expected: a one-page PDF with the letterhead.**
- [ ] **Step 6: Commit: `feat(core): PDF on Vercel chromium, signed uploads, cron job route, API docs`.**

---

### Task 9: Client foundation — copied design system, API client, session, auth pages, rewrites

**Files:**
- Copy from HRMS `client/`:
  - config: `components.json`, `postcss.config.mjs`, `eslint.config.mjs`, `tsconfig.json`, `app/globals.css`, `tools/design-ratchet.mjs`
  - `components/ds/*` and `components/ui/*` (with tests)
  - `lib/api/client.ts` (+test), `lib/auth/{session-context.tsx, token-refresh.ts, return-to.ts, use-identity.ts, use-sign-out.ts}` (+tests)
  - `app/(auth)/{layout.tsx, auth-shell.tsx, auth-form-ui.tsx, login, forgot-password, reset-password, change-password}`
- Create: `client/package.json` (HRMS client deps minus tiptap, plus `cmdk`, `@number-flow/react` and `zustand`; `sonner` is already in HRMS; scripts `dev`, `build`, `start`, `lint`, and `test: tsx --test "lib/**/*.test.ts" "components/**/*.test.ts" "proxy.test.ts"`), `client/next.config.ts`, `client/proxy.ts`, `client/lib/api/{auth.ts, types.ts}`, `client/lib/permissions.ts`, `client/app/motion.css` (the `--ease-out`, `--ease-in-out` and `--ease-drawer` tokens, the button `:active` scale and the reduced-motion rules; imported from `globals.css`)
- `app/layout.tsx` mounts `<Toaster />` from the copied `components/ui/sonner.tsx` once, and every mutation's error path calls `toast.error(message)`.
- Test: `proxy.test.ts`, `lib/api/client.test.ts` (adapted)

**Interfaces:**
- Consumes: the server's `/api/auth/*` and `/api/auth/me` (Task 5).
- Produces:
  - `next.config.ts` rewrites `{ source: "/api/:path*", destination: \`${process.env.API_ORIGIN}/api/:path*\` }`. `API_ORIGIN` is server-side only. **All** API calls go through same-origin `/api` (D-30).
  - `apiFetch<T>(path: string, init?: RequestInit): Promise<T>` with a Bearer token from the session, a single-flight refresh on 401, and a thrown `ApiError { status, message, details }`.
  - `useSession(): { user: PublicUser | null; permissions: Set<PermissionKey>; loading: boolean }`.
  - `can(perms: Set<PermissionKey>, ...anyOf: PermissionKey[]): boolean`.
  - `PermissionKey` and `Role` TS unions, hand-mirrored from the server. Add a comment naming `server/src/core/permissions.ts` as the source, the same practice as HRMS `client/lib/api/types.ts`.
  - `proxy.ts` protects every path except `/login`, `/forgot-password`, `/reset-password`, `/_next`, `/api`, and static files. It redirects to `/login?returnTo=` when the `refreshToken` cookie is absent.
  - A user with `mustChangePassword` is sent to `/change-password` before any app page.
  - The login page has a single "Email" field (the HRMS staff/admin split is removed).

- [ ] **Step 1: Copy the files. Remove HRMS-only imports (employee, sales, salesRole) until `npx tsc --noEmit` is clean. Run `npm test`. Expected: the copied tests PASS.**
- [ ] **Step 2: Write the failing `proxy.test.ts` cases.**

```ts
test("redirects / to /login when no refresh cookie", () => { /* location /login?returnTo=%2F */ })
test("lets /login through without a cookie", () => {})
test("lets /api/* through untouched", () => {})
test("lets /admin/users through when the cookie is present", () => {})
```
- [ ] **Step 3: Run `npm test`. Expected: FAIL. Then implement `proxy.ts` and `next.config.ts`.**
- [ ] **Step 4: Run `npm test && npm run lint && npm run build` with `API_ORIGIN=http://localhost:4000`. Expected: all pass, and the build succeeds.**
- [ ] **Step 5: Manual check: run the server and client. Sign in as the seed admin, get forced to change password, land on `/`.**
- [ ] **Step 6: Commit: `feat(client): design system, API client via same-origin rewrite, session, auth pages`.**

---

### Task 10: App shell, "Waiting for me", notifications, admin screens

**Files:**
- Server create: `server/src/modules/dashboard/{dashboard.waiting.ts, dashboard.routes.ts}` (+tests); add `GET /api/settings/health` to `settings.routes.ts` (logic in `settings.service.ts`)
- Client create:
  - `components/shell/{app-shell.tsx, nav.tsx, notification-bell.tsx, command-menu.tsx, mobile-nav-drawer.tsx}`
  - `lib/nav.ts`, `lib/dates.ts`, `lib/commands.ts`, `lib/api/{dashboard.ts, notifications.ts, users.ts, departments.ts, settings.ts}`
  - `lib/stores/{ui-store.ts, users-filter-store.ts}` (zustand)
  - `app/(app)/{layout.tsx, page.tsx, notifications/page.tsx}`
  - `app/(app)/admin/{users/page.tsx, users/[id]/page.tsx, departments/page.tsx, settings/page.tsx}`
  - `components/admin/{user-form-dialog.tsx, permission-matrix.tsx, department-form-dialog.tsx, settings-form.tsx}`
  - `app/(app)/admin/users/import/page.tsx`, adapted from HRMS `components/import-export/{import-dialog.tsx, import-guide.tsx}`. It covers download template → upload → preview with row issues → commit → a "Send invites (N left)" button that loops `send-pending` with a progress count
- Test: `dashboard.waiting.test.ts`, `settings.health.test.ts`, `client/lib/dates.test.ts`, `client/lib/nav.test.ts`

**Interfaces:**
- Consumes: `getAccess`, `Access`, `holdersOf`, `STAGE_CRITICAL_KEYS`, and the Task 6 and Task 7 routes.
- Produces:
  - `interface WaitingItem { kind: string; refNo: string; title: string; stageLabel: string; since: string /*ISO*/; href: string }`
  - `registerWaitingProvider(fn: (ctx: { userId: string; access: Access }) => Promise<WaitingItem[]>): void`
  - `GET /api/dashboard/waiting` → `{ items: WaitingItem[] }`, sorted by `since` ascending (oldest first, 01 §7)
  - `settingsHealth(): Promise<{ missingHolders: PermissionKey[]; departmentsWithoutReviewer: { id: string; name: string }[] }>`
  - P0 provider: holders of `settings.manage` get one item per health problem. For example `{ kind: "SETUP", refNo: "SETUP", title: "No one can approve POs", stageLabel: "Setup", since: <now>, href: "/admin/users" }`.
  - Client: `daysSince(iso: string, now?: Date): number` counts calendar days in Asia/Dhaka.
  - Client: `formatDate(iso): string` returns `22 Nov 2026`.
  - Client: `NAV_ITEMS: { href; label; icon; anyOf: PermissionKey[] }[]` for P0: Home `[]`, Notifications `[]`, Users `["user.manage"]`, Departments `["user.manage"]`, Settings `["settings.manage"]`.
  - Client: `visibleNav(perms)`.
  - Client: `useUiStore` (zustand) with `{ sidebarCollapsed: boolean; commandOpen: boolean; setSidebarCollapsed; setCommandOpen }`. Only `sidebarCollapsed` is persisted (`persist`, key `rg-ui`, localStorage wrapped in try/catch).
  - Client: `useUsersFilterStore` with `{ q, departmentId, role, active, set, reset }`, persisted (key `rg-users-filter`). It feeds the TanStack Query key; it is never a copy of the results.
  - Client: `buildCommands(perms, nav): Command[]`, where `Command = { id; label; group: "Go to" | "Actions"; keywords: string[]; href?: string; run?: () => void }`. P0 commands:
    - every visible nav item
    - "New user" (`user.manage`)
    - "Change password"
    - "Sign out"
  - The command menu also runs a debounced user search (250 ms) through `GET /api/users?q=` when the person has `user.manage`.
  - `CommandMenu`: `cmdk` `Command` inside the Base UI `Dialog`. It opens with ⌘K / Ctrl+K and from a search button in the top bar, with **no open/close transition**.
  - The Home count, "Waiting for me (N)", and the notification badge use `<NumberFlow value={n} />`.
  - `MobileNavDrawer`: at widths < 768 px the sidebar is a bottom drawer (Base UI `Drawer`, D-32), with `--ease-drawer`.

- [ ] **Step 1: Write the failing tests.**

```ts
// server
it("sorts waiting items oldest first across providers", async () => {})
it("a provider that throws does not break the others (item omitted, error logged)", async () => {})
it("settingsHealth lists every STAGE_CRITICAL_KEY with zero active holders", async () => {})
it("settingsHealth lists departments with no reviewer when no dept_review_any holder exists", async () => {})
// client (tsx --test)
test("daysSince counts Dhaka calendar days", () => {
  assert.equal(daysSince("2026-11-21T18:30:00Z", new Date("2026-11-22T17:00:00Z")), 0) // both 22 Nov in Dhaka
  assert.equal(daysSince("2026-11-21T17:00:00Z", new Date("2026-11-22T06:00:00Z")), 1)
})
test("formatDate", () => assert.equal(formatDate("2026-11-22T06:00:00Z"), "22 Nov 2026"))
test("visibleNav hides Users for an EMPLOYEE", () => {})
test("buildCommands omits 'New user' without user.manage", () => {})
test("buildCommands includes every visibleNav item exactly once under 'Go to'", () => {})
test("ui-store persists sidebarCollapsed but not commandOpen", () => {})
test("ui-store survives localStorage throwing (private mode)", () => {})
```
- [ ] **Step 2: Run `cd server && npx vitest run src/modules/dashboard src/core/settings*` and `cd client && npm test`. Expected: FAIL.**
- [ ] **Step 3: Implement the server side, then the client screens.**
  - **Shell:** sidebar from `visibleNav`, the user menu (change password, sign out), and the bell with the unread count, polled every 60 s through TanStack Query.
  - **Home:** a "Waiting for me" table with the columns Ref, Title, Stage and Days (from `daysSince`). The empty state reads "Nothing is waiting for you."
  - **Users:** list with filters, Create dialog, row actions (edit, resend invite, deactivate/reactivate). Deactivate shows the 409 blockers as a list: "Give *Approve POs* to someone else first".
  - **User detail:** a permission matrix where each key shows `role default ✓/–` and an override selector (Default / Grant / Remove). Grant is disabled for EMPLOYEE on price.view and vendor.view, with the tooltip "Employees can never see prices or vendors".
  - **Departments:** table + dialog.
  - **Settings:** a form per key, plus the health panel.
- [ ] **Step 4: Run both test suites, and `npm run lint && npm run build` in the client. Expected: PASS.**
- [ ] **Step 5: Manual check (local):**
  1. Create an IT Manager and an Employee.
  2. As the admin, see "No one can approve…" items disappear as roles are filled.
  3. Grant FINANCE `price.view`, and confirm Grant is disabled for the Employee.
  4. Deactivate the only IT Manager → see the blocker message.
  5. Phone width (375 px): the shell collapses to the bottom drawer, with no horizontal scroll.
  6. Ctrl+K opens the command menu instantly. Typing "set" jumps to Settings. A user's name finds them.
  7. A failed save shows a sonner error toast with the server's message.
- [ ] **Step 6: Commit: `feat: app shell, waiting-for-me, notifications, admin users/departments/settings`.**

---

### Task 11: CI, Vercel projects, staging database, deployed smoke test

**Files:**
- Create: `.github/workflows/ci.yml`, `docs/runbooks/deploy.md`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - CI jobs:
    - `server` (Postgres 16 service: `npm ci`, `prisma generate`, `npm test`, `prisma migrate deploy` on the service DB, `npm run test:int`)
    - `client` (`npm ci`, `npm test`, `npm run lint`, `npm run build` with `API_ORIGIN=http://localhost:4000`)
    - on a PR: `migrate-staging` (`prisma migrate deploy` with secret `STAGING_DIRECT_URL`)
    - on push to `main`: `release`, which needs server + client to pass, then runs `prisma migrate deploy` with secret `PROD_DIRECT_URL`, then `vercel deploy --prod` for both projects using `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_API` and `VERCEL_PROJECT_ID_WEB`
  - `docs/runbooks/deploy.md`: every env var per environment, how to roll back (`vercel rollback` + forward-only migrations), and how to run the seed against production once

- [ ] **Step 1: Write `ci.yml`. Push to a GitHub repo; ask the user which org/name first, because creating it is outward-facing. Expected: the server and client jobs pass on the first PR.**
- [ ] **Step 2: Human step: the user or a Bytespate admin creates the accounts and resources. Claude doesn't create accounts or enter secrets.**
  1. Vercel team on Pro.
  2. Project `rg-assets-api`, root `server/`, region `sin1`.
  3. Project `rg-assets-web`, root `client/`.
  4. Two Supabase projects in Singapore: `rg-assets-staging` and `rg-assets-prod`, with PITR enabled on prod.
  5. Cloudinary.
  6. Set env vars from the runbook:
     - Preview: `MAIL_MODE=redirect`, `MAIL_REDIRECT_TO=<internal inbox>`, staging DB.
     - Production: `MAIL_MODE=live` only at go-live, `log` until then.
     - Web: `API_ORIGIN` = the API project URL.
- [ ] **Step 3: Open a PR. Expected: `migrate-staging` applies `0001_init` to staging, and Vercel builds a preview for both projects.**
- [ ] **Step 4: Run the seed once against staging. Then smoke-test the preview URL:**
  - sign in → forced password change → home shows the setup items
  - `/api/health/pdf` downloads the letterhead PDF (this proves Chromium runs in the function under 250 MB)
  - `/api/docs` renders Swagger UI with its assets (preview has `API_DOCS` on)
  - an invite email arrives at the redirect inbox with subject `[to: …]`
  - `POST /api/uploads/sign`, then a direct browser upload of a 6–10 MB photo to Cloudinary, succeeds
  - `curl -H "Authorization: Bearer $CRON_SECRET" <api>/api/jobs/heartbeat` → 200
- [ ] **Step 5: Merge to `main`. Expected: `release` migrates prod and deploys both projects. The heartbeat cron shows in the Vercel dashboard, and `jobs.lastHeartbeat` updates the next day after 03:00 UTC.**
- [ ] **Step 6: Commit the runbook: `docs: deploy runbook`.**
