# PeopleCore

A production-oriented, multi-tenant HRMS platform built as an npm-workspaces monorepo.

**Status: Phase 1 — Foundation & Architecture.** This phase establishes the application
shell, contracts, data model, developer tooling, and design language. Authentication,
permissions, and HR workflows are intentionally **not implemented** yet.

---

## What Phase 1 includes

- A strict TypeScript monorepo with independently runnable web and API applications.
- A React application shell with routing, responsive navigation, and a distinctive
  enterprise visual system.
- An Express API with validated environment configuration, structured request logging,
  centralized errors, liveness/readiness endpoints, and graceful shutdown.
- A Prisma 7 schema for `Organization`, `User`, `Membership`, and `Role`, including an
  initial PostgreSQL migration.
- Shared TypeScript domain types, Zod schemas, validation helpers, and API response
  contracts consumed by both applications.
- ESLint, Prettier, Vitest, Docker Compose, CI, and environment examples.

## Architecture

```text
PeopleCore/
├── apps/
│   ├── server/                 # Express API
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/
│   │   ├── src/
│   │   │   ├── config/         # Environment loading + validation
│   │   │   ├── db/             # Prisma client and PostgreSQL adapter
│   │   │   ├── http/           # API errors and response helpers
│   │   │   ├── lib/            # Logger and timeout utilities
│   │   │   ├── middleware/     # Request ID, errors, 404 handling
│   │   │   ├── routes/         # Health and readiness routes
│   │   │   ├── app.ts          # Express application factory
│   │   │   └── index.ts        # Bootstrap + graceful shutdown
│   │   └── test/
│   └── web/                    # React application
│       ├── public/
│       └── src/
│           ├── components/     # Shell, UI primitives, overview modules
│           ├── content/        # Planned-page content
│           ├── hooks/          # System status polling
│           ├── lib/            # API client, formatting, navigation
│           └── pages/          # Overview, placeholders, design system, 404
├── packages/
│   └── shared/                 # Contracts, domain types, Zod utilities
├── .github/workflows/ci.yml
├── docker-compose.yml
└── package.json                # Workspace scripts
```

### Boundaries

- `@peoplecore/shared` has no framework or runtime dependencies beyond Zod.
- The API does not import from the web application, and the web application only consumes
  the API through HTTP and shared contracts.
- Prisma remains server-only. The generated client is not imported by the browser.
- `apps/web` and `apps/server` are independently runnable with workspace scripts once the
  shared package has been built (the root lifecycle scripts handle this automatically).

## Stack

| Layer      | Technology                                            |
| ---------- | ----------------------------------------------------- |
| Monorepo   | npm workspaces, Node.js 22.12+/24+, TypeScript 5.9    |
| Frontend   | React 19, Vite 8, React Router 7, Tailwind CSS 4      |
| Backend    | Node.js, Express 5, Pino                              |
| Database   | PostgreSQL 17, Prisma ORM 7 with `@prisma/adapter-pg` |
| Validation | Zod 4 (shared contracts and server environment)       |
| Testing    | Vitest 5, Supertest                                   |
| Tooling    | ESLint 10 flat config, typescript-eslint, Prettier 3  |

## Prerequisites

- Node.js `^22.12.0`, `^24.0.0`, or `>=26.0.0`
- npm `>=10.9.0`
- Docker with Compose **or** a local PostgreSQL 15+ instance

## Quick start

```powershell
git clone https://github.com/Santhosh0987debug/PeopleCore.git
cd PeopleCore
Copy-Item .env.example .env
npm install
docker compose up -d
npm run db:migrate:deploy
npm run dev
```

Open:

- Web: <http://localhost:5173>
- API health: <http://localhost:4000/api/health>
- API readiness: <http://localhost:4000/api/ready>

`npm install` runs the root `postinstall`, which builds the shared package and generates
the Prisma client. The generated client and all build output are ignored by Git.

If Docker is unavailable, create a local PostgreSQL database and point `DATABASE_URL` in
`.env` at it. The local Compose credentials are disposable development defaults — replace
them for any shared environment.

### Applying versus creating migrations

```powershell
# Apply committed migrations
npm run db:migrate:deploy

# Create a migration after editing the schema (run from the server workspace)
npm run db:migrate -w @peoplecore/server -- --name add_example
```

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`.

| Variable               | Default                                                 | Purpose                                          |
| ---------------------- | ------------------------------------------------------- | ------------------------------------------------ |
| `HOST`                 | `0.0.0.0`                                               | API bind address                                 |
| `PORT`                 | `4000`                                                  | API port                                         |
| `DATABASE_URL`         | `postgresql://peoplecore:peoplecore@localhost:5432/...` | PostgreSQL connection string                     |
| `DATABASE_POOL_MAX`    | `10`                                                    | Maximum PostgreSQL pool connections              |
| `CORS_ORIGIN`          | `http://localhost:5173`                                 | Comma-separated allowed browser origins          |
| `LOG_LEVEL`            | `info` in code, `debug` in example                      | Pino log level                                   |
| `READINESS_TIMEOUT_MS` | `2500`                                                  | Maximum database readiness check duration        |
| `SHUTDOWN_TIMEOUT_MS`  | `10000`                                                 | Maximum graceful shutdown duration               |
| `SERVICE_VERSION`      | `0.1.0`                                                 | Version returned by the health endpoint          |
| `VITE_API_BASE_URL`    | empty                                                   | Optional absolute API base URL for the web build |
| `API_PROXY_TARGET`     | `http://localhost:4000`                                 | Vite development/preview proxy target            |
| `POSTGRES_USER`        | `peoplecore`                                            | Local Compose PostgreSQL user                    |
| `POSTGRES_PASSWORD`    | `peoplecore`                                            | Local Compose PostgreSQL password                |
| `POSTGRES_DB`          | `peoplecore`                                            | Local Compose database name                      |
| `POSTGRES_PORT`        | `5432`                                                  | Local Compose host port                          |

`NODE_ENV` is intentionally not part of the shared `.env` file. Vite reads it from the
process environment, so putting `development` in `.env` would leak a development React build
into a production frontend build. The API defaults to `development`; set `NODE_ENV=production`
externally when deploying.

The API validates its environment at startup and fails with a safe, aggregate error
message. Validation errors never echo connection strings or credentials.

## Root commands

| Command                     | Purpose                                                       |
| --------------------------- | ------------------------------------------------------------- |
| `npm run dev`               | Build shared, then run shared watch, API watch, and Vite      |
| `npm run build`             | Build shared → API → web in dependency order                  |
| `npm run lint`              | ESLint with zero warnings allowed                             |
| `npm run typecheck`         | TypeScript across all workspaces                              |
| `npm run test`              | Vitest across all workspaces                                  |
| `npm run format`            | Format with Prettier                                          |
| `npm run format:check`      | Verify formatting                                             |
| `npm run verify`            | Format, lint, typecheck, tests, Prisma validation, and builds |
| `npm run db:generate`       | Generate the Prisma client                                    |
| `npm run db:validate`       | Validate the Prisma schema                                    |
| `npm run db:migrate`        | Create/apply a development migration                          |
| `npm run db:migrate:deploy` | Apply committed migrations                                    |
| `npm run db:studio`         | Open Prisma Studio                                            |

Workspace-specific commands are also available, for example:

```powershell
npm run dev -w @peoplecore/server
npm run dev -w @peoplecore/web
npm run start -w @peoplecore/server
npm run preview -w @peoplecore/web
```

## API

Base path: `/api`. Responses use a shared envelope from `packages/shared`.

### `GET /api/health`

Liveness only — does not touch the database. Returns `200` while the process is serving.

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "peoplecore-api",
    "version": "0.1.0",
    "uptimeSeconds": 42.123,
    "timestamp": "2026-01-01T12:00:00.000Z"
  },
  "meta": {
    "requestId": "9e1651d9-...",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

### `GET /api/ready`

Checks PostgreSQL with a bounded query. Returns `200` when ready. Returns `503` with
`SERVICE_NOT_READY` and typed checks when the database is unavailable or the check times
out.

```json
{
  "success": true,
  "data": {
    "status": "ready",
    "checks": {
      "database": { "status": "up", "latencyMs": 3.4 }
    },
    "timestamp": "2026-01-01T12:00:00.000Z"
  },
  "meta": {
    "requestId": "9e1651d9-...",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

### Operational behavior

- Every response carries `X-Request-Id`. Valid caller-supplied IDs are preserved;
  otherwise a UUID is generated.
- API responses are marked `Cache-Control: no-store`.
- CORS is restricted to configured origins.
- Errors use a stable envelope:

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "No route matches GET /api/unknown."
  },
  "meta": {
    "requestId": "9e1651d9-...",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

- Request logs are structured JSON via Pino. Health and readiness probes are excluded from
  access logs to avoid noise. Authorization and cookie headers are redacted.
- `SIGINT`/`SIGTERM` stop accepting connections, close idle connections, disconnect Prisma,
  and force-exit only after `SHUTDOWN_TIMEOUT_MS`.

## Database schema

Schema: `apps/server/prisma/schema.prisma`. Connection URLs live in `prisma.config.ts`, as
required by Prisma 7.

| Model              | Purpose                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------- |
| `Organization`     | Tenant boundary. Unique slug, timestamps.                                               |
| `User`             | Global identity. Unique email, names, timestamps. No password or credential fields yet. |
| `Membership`       | Connects a `User` to an `Organization`; unique per `(organizationId, userId)`.          |
| `Role`             | Organization-scoped role definition; unique per `(organizationId, key)`.                |
| `MembershipStatus` | `INVITED`, `ACTIVE`, `SUSPENDED`.                                                       |

Design decisions:

- Identity and tenancy are separate: one user can hold memberships in multiple organizations.
- `Membership.roleId` is nullable so invitations and future assignment flows are not forced
  to invent a role. Deleting a role sets the assignment to `NULL`; deleting an organization
  or user cascades to memberships.
- Timestamps use `timestamptz(3)`; IDs are database-generated UUIDs (`gen_random_uuid()`).
- Indexes cover tenant/status lookups, user lookups, and role assignments.
- **No permissions are enforced.** The role model is structural foundation only. Request
  authorization and RBAC belong to a later phase.

## Frontend

Routes:

| Route           | Purpose                                                             |
| --------------- | ------------------------------------------------------------------- |
| `/`             | Overview dashboard shell with live API/database readiness           |
| `/people`       | Clearly labelled placeholder for the future people directory        |
| `/organization` | Clearly labelled placeholder for future organization administration |
| `/design`       | Living design-system reference                                      |
| `*`             | Branded 404                                                         |

The overview polls `/api/health` and `/api/ready` every 30 seconds and degrades gracefully:
the interface remains usable when the API or database is offline. No employee data is
fabricated.

Visual direction:

- Self-hosted **Newsreader** (editorial display) and **Manrope** (interface) fonts.
- Warm bone canvas, deep ink navigation, clay signal color, sage/brass accents.
- Sharp editorial rules, numbered metadata, restrained geometry, and no generic blue SaaS
  dashboard treatment.
- Responsive drawer navigation, skip link, visible focus states, reduced-motion support,
  and semantic headings.

## Verification

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run db:validate
npm run build
```

Or run everything:

```powershell
npm run verify
```

Manual checks:

```powershell
Invoke-RestMethod http://localhost:4000/api/health
Invoke-RestMethod http://localhost:4000/api/ready
Invoke-WebRequest http://localhost:5173
```

CI (`.github/workflows/ci.yml`) installs dependencies, applies migrations to a PostgreSQL
service, runs the full verification suite, and smoke-tests both health endpoints against a
production build.

## Phase 1 boundaries

Out of scope by design:

- Authentication, sessions, password handling, and MFA.
- RBAC enforcement and permission checks.
- Employee records, invitations, payroll, leave, documents, and notifications.
- Background jobs and audit logging.

The placeholder routes and labels make these boundaries explicit rather than simulating
functionality that does not exist.

## Repository hygiene

- `.env`, generated Prisma output, and all build output are ignored.
- `package-lock.json` and migrations are committed.
- The only credentials in the repository are explicitly disposable local Compose defaults
  in `.env.example` and CI. No production secrets are committed.
