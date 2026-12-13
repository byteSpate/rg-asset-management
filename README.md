---
owner: reza
status: active
last_reviewed: 2026-12-08
---

# Rising Group Asset Management

A web app that follows an item from the first request to the person who uses it: requisition,
IT decision, quotations, purchase order, delivery, quality check (QC), asset tag, handover,
and the item's history and warranty. It is built for Rising Group's one-month pilot.
`PRODUCT.md` says who uses it and why.

## What is in this repo

| Folder | What it is |
|---|---|
| `server/` | The API: Express 5, TypeScript, Prisma 7, PostgreSQL. Runs on Vercel as one function. |
| `client/` | The web app: Next.js 16 (App Router), React 19, TanStack Query. Runs on Vercel. |
| `docs/` | Design, decisions, runbooks and plans. See [Docs](#docs) below. |
| `scripts/` | `smoke.mjs` (a browser check of every menu page) and the guide video build. |
| `docker-compose.yml` | Postgres 16 for local work only. |

There are two separate npm projects with no root `package.json`. Always `cd server` or
`cd client` first.

## Run it on your machine

You need Node 24 (`engines` in both `package.json` files) and Docker.

**1. Start the database.** This runs Postgres on port **5433** with a database called `assets`.

```bash
docker compose up -d postgres
```

**2. Set up the API.**

```bash
cd server
cp .env.example .env
npm install
npx prisma migrate deploy
npm run seed
npm run dev
```

- `npm install` also builds the Prisma client (`postinstall`).
- `npm run seed` adds two departments, the default categories and one System Administrator
  (`admin@rising.local`). It prints a **temporary password once**. The first sign-in asks for a new one.
- The API runs at `http://localhost:4000`. Check it at `http://localhost:4000/api/health`.
- The API docs (Swagger) are at `http://localhost:4000/api/docs`.

**3. Set up the web app** (in a second terminal).

```bash
cd client
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` and sign in as the admin.

### Demo data (optional)

The demo seeds add one person per role (`demo@admin.com`, `demo@employee.com`, and so on),
vendors, stock items and a few requisitions at different stages. They **refuse** any database
whose name does not end in `_test` or `_local`, so name the local one on purpose:

```bash
cd server
DEMO_SEED_DATABASE=assets DEMO_PASSWORD=pick-a-local-password npm run seed:demo
DEMO_SEED_DATABASE=assets npm run seed:demo-vendors
DEMO_SEED_DATABASE=assets DEMO_PASSWORD=pick-a-local-password npm run seed:demo-activity
```

With `DEMO_PASSWORD` set, every demo user gets that password and no forced change. To show the
demo accounts on the sign-in page, set `NEXT_PUBLIC_DEMO_MODE=1` and the same password as
`NEXT_PUBLIC_DEMO_PASSWORD` in `client/.env.local`, then restart `npm run dev`.

Never run the demo seeds against staging or production. The accounts use real email domains.

### Files and email on your machine

- **Uploads** (invoice photos, quotations) go to `server/.local-media/` because
  `MEDIA_DRIVER=local` is set in `.env.example`. Staging and production use Cloudinary.
- **Email** is printed to the API console and never sent, because `MAIL_MODE` defaults to `log`.
- **PDFs** (letters, POs, reports) need Chrome or Chromium. Set `CHROME_EXECUTABLE_PATH` in
  `server/.env`.

Every setting is listed, with what it does, in `server/.env.example` and `client/.env.example`.

## Tests

| Command | Where | What it runs |
|---|---|---|
| `npm test` | `server/` | Type check, then the unit and route tests (Vitest). No database needed. |
| `npm run test:int` | `server/` | Integration tests against real Postgres. They use the `assets_test` database on port 5433 and apply migrations first. |
| `npm test` | `client/` | Client unit tests (`node --test` through tsx). |
| `npm run lint` | `client/` | ESLint. |
| `npm run build` | `client/` | Next.js production build. |

Create the test database once before the first `npm run test:int`:

```bash
docker compose exec postgres createdb -U postgres assets_test
```

CI (`.github/workflows/ci.yml`) runs all of these on every pull request and on pushes to `main`
and `staging`.

## How it is deployed

Two Vercel projects deploy from `main`: one for `server/`, one for `client/`. The database is
Supabase Postgres in Singapore. CI applies database migrations. The steps, the settings and
what to check are in [docs/runbooks/deploy.md](docs/runbooks/deploy.md).

## Docs

Read them in this order:

| Doc | Read it to learn |
|---|---|
| [PRODUCT.md](PRODUCT.md) | Who uses the app and what it is for |
| [docs/02-architecture.md](docs/02-architecture.md) | How the parts fit together: modules, data, the requisition stages |
| [docs/permissions.md](docs/permissions.md) | Which role can do what |
| [docs/03-decisions.md](docs/03-decisions.md) | Why things are the way they are (D-01 to D-32) |
| [docs/runbooks/deploy.md](docs/runbooks/deploy.md) | How to deploy, and the settings for each environment |
| [docs/06-go-live-runbook.md](docs/06-go-live-runbook.md) | The steps to take the pilot live |
| [DESIGN.md](DESIGN.md) | The look of the app: colours, type, components |
| [AGENTS.md](AGENTS.md) | Rules for AI agents (and people) changing the code |

Background, kept for the record: [01-product-design.md](docs/01-product-design.md) (what was
planned from the SRS), [00-srs-vs-hrms-drift.md](docs/00-srs-vs-hrms-drift.md),
[04-hrms-reuse-map.md](docs/04-hrms-reuse-map.md), [05-pilot-plan.md](docs/05-pilot-plan.md),
and the phase plans in `docs/superpowers/plans/`.

### When you change something, update the doc in the same commit

| You change | Update |
|---|---|
| An environment variable | `server/.env.example` or `client/.env.example`, and `docs/runbooks/deploy.md` |
| A role or permission default | Run `npm run docs:permissions` in `server/` to rebuild `docs/permissions.md` |
| A database table or a requisition stage | `docs/02-architecture.md` (the diagrams in "As built") |
| A big decision that is hard to undo | Add a `D-` entry to `docs/03-decisions.md` |
| A route or request body | Nothing by hand: the OpenAPI spec is built from the zod schemas (`server/src/apiDocs/`) |
| What a page does for its users | The role guide in `docs/training/` |
| How to deploy | `docs/runbooks/deploy.md` |

## Owner

reza (Bytespate) owns the code and every doc in this repo.
