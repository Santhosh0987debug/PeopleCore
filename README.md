# PeopleCore

A production-oriented, multi-tenant HRMS platform built as an npm-workspaces monorepo.

**Status: Phase 3 — Organization Management & Role-Based Access Control.** Phase 1 established
the application shell, contracts, data model, tooling, and design language. Phase 2 added
secure accounts, organization onboarding, database-backed sessions, and authenticated routes.
Phase 3 adds a system permission catalog, organization-scoped roles, member and role
administration, tenant switching, and an append-only audit log. Employee records, invitations,
attendance, leave, payroll, and self-service workflows remain intentionally out of scope.

---

## What is implemented

- A strict TypeScript monorepo with independently runnable web and API applications.
- A React application shell with responsive navigation, protected routes, session restoration,
  and a distinctive warm bone/ink/clay/sage/brass visual system.
- Email/password registration and login with Argon2id password hashing.
- Transactional onboarding that creates a `User`, `Organization`, all four system roles, the
  owner `Membership`, and the initial `Session` in one database transaction.
- Server-held sessions with opaque 256-bit tokens, SHA-256 token hashes at rest, expiry,
  revocation, rotation, and an active-organization pointer.
- HTTP-only, SameSite=Lax session cookies that become Secure when `NODE_ENV=production`.
- Login rate limiting, generic credential failures, centralized errors, and no sensitive
  credential or session data in API responses or request logs.
- A Prisma 7 schema and committed PostgreSQL migrations for organizations, users, credentials,
  memberships, roles, permissions, role grants, sessions, and audit events.
- System-defined permission catalog covering organization, member, role, employee, attendance,
  leave, payroll, and reporting modules.
- Organization-scoped roles with an immutable system baseline (Owner, Admin, HR Manager,
  Employee) plus editable custom roles.
- Tenant-scoped organization settings, member directory and detail, role assignment, member
  removal, role management, and a permission editor.
- Server-enforced authorization on every organization endpoint. Non-members receive `403`,
  cross-tenant resource identifiers receive `404`, and actors cannot grant permissions they do
  not hold.
- Last-owner protection using a transaction with a row lock; concurrent demotions cannot leave
  an organization without an owner.
- An append-only audit trail for settings changes, member role changes, member removals, and
  role create/update/delete operations.
- Shared TypeScript types and Zod contracts for auth inputs, organization management payloads,
  permission keys, and safe response projections.
- ESLint, Prettier, Vitest, Supertest, Docker Compose, and CI.

## Architecture

```text
PeopleCore/
├── apps/
│   ├── server/                 # Express API
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── migrations/
│   │   ├── src/
│   │   │   ├── auth/           # Hashing, tokens, sessions, auth service
│   │   │   ├── config/         # Environment loading + validation
│   │   │   ├── db/             # Prisma client and PostgreSQL adapter
│   │   │   ├── http/           # API errors and response helpers
│   │   │   ├── lib/            # Logger, timeout, Prisma error helpers
│   │   │   ├── middleware/     # Request ID, auth, tenant, rate limit, errors, 404
│   │   │   ├── rbac/           # Seed, authorization, organization service, audit
│   │   │   ├── routes/         # Health, readiness, auth, organization routes
│   │   │   ├── app.ts          # Express application factory
│   │   │   └── index.ts        # Bootstrap + graceful shutdown
│   │   └── test/               # Health, auth, environment, organization tests
│   └── web/                    # React application
│       ├── public/
│       └── src/
│           ├── auth/           # Provider, hooks, guards
│           ├── components/     # Shell, forms, organization UI, primitives
│           ├── content/        # Planned-page content
│           ├── hooks/          # System status polling
│           ├── lib/            # API clients, errors, permissions, navigation
│           └── pages/          # Auth, overview, organization, design, 404
├── packages/
│   └── shared/                 # Contracts, domain types, Zod utilities
├── .github/workflows/ci.yml
├── docker-compose.yml
└── package.json                # Workspace scripts
```

### Boundaries

- `@peoplecore/shared` has no framework or runtime dependencies beyond Zod.
- The API does not import from the web application. The web application consumes the API
  through HTTP and shared contracts.
- Prisma remains server-only. The generated client is never imported by the browser.
- Passwords and session tokens never cross into shared response contracts. Auth responses
  contain only safe user, organization, role, and membership projections.

## Stack

| Layer      | Technology                                            |
| ---------- | ----------------------------------------------------- |
| Monorepo   | npm workspaces, Node.js 22.12+/24+, TypeScript 5.9    |
| Frontend   | React 19, Vite 8, React Router 7, Tailwind CSS 4      |
| Backend    | Node.js, Express 5, Pino                              |
| Auth       | Argon2id via `@node-rs/argon2`, opaque DB sessions    |
| Access     | Organization-scoped RBAC, permission subsets, audit   |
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
- Register: <http://localhost:5173/register>
- Login: <http://localhost:5173/login>
- API health: <http://localhost:4000/api/health>
- API readiness: <http://localhost:4000/api/ready>

`npm install` runs the root `postinstall`, which builds the shared package and generates the
Prisma client. The generated client and all build output are ignored by Git.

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

Copy `.env.example` to `.env`. Never commit `.env` or real credentials.

| Variable                          | Default                                                 | Purpose                                             |
| --------------------------------- | ------------------------------------------------------- | --------------------------------------------------- |
| `HOST`                            | `0.0.0.0`                                               | API bind address                                    |
| `PORT`                            | `4000`                                                  | API port                                            |
| `DATABASE_URL`                    | `postgresql://peoplecore:peoplecore@localhost:5432/...` | PostgreSQL connection string                        |
| `DATABASE_POOL_MAX`               | `10`                                                    | Maximum PostgreSQL pool connections                 |
| `CORS_ORIGIN`                     | `http://localhost:5173`                                 | Comma-separated allowed browser origins             |
| `LOG_LEVEL`                       | `info` in code, `debug` in example                      | Pino log level                                      |
| `READINESS_TIMEOUT_MS`            | `2500`                                                  | Maximum database readiness check duration           |
| `SHUTDOWN_TIMEOUT_MS`             | `10000`                                                 | Maximum graceful shutdown duration                  |
| `SERVICE_VERSION`                 | `0.1.0`                                                 | Version returned by the health endpoint             |
| `TRUST_PROXY`                     | `false`                                                 | Trust proxy headers for client IP and HTTPS cookies |
| `SESSION_TTL_HOURS`               | `168`                                                   | Absolute session lifetime (7 days)                  |
| `SESSION_ROTATION_HOURS`          | `12`                                                    | Rotate the session token after this age             |
| `LOGIN_RATE_LIMIT_MAX`            | `10`                                                    | Login attempts allowed per client per window        |
| `LOGIN_RATE_LIMIT_WINDOW_MINUTES` | `15`                                                    | Login rate-limit window                             |
| `VITE_API_BASE_URL`               | empty                                                   | Optional absolute API base URL for the web build    |
| `API_PROXY_TARGET`                | `http://localhost:4000`                                 | Vite development/preview proxy target               |
| `POSTGRES_USER`                   | `peoplecore`                                            | Local Compose PostgreSQL user                       |
| `POSTGRES_PASSWORD`               | `peoplecore`                                            | Local Compose PostgreSQL password                   |
| `POSTGRES_DB`                     | `peoplecore`                                            | Local Compose database name                         |
| `POSTGRES_PORT`                   | `5432`                                                  | Local Compose host port                             |

`NODE_ENV` is intentionally not part of the shared `.env` file. Vite reads it from the
process environment, so putting `development` in `.env` would leak a development React build
into a production frontend build. The API defaults to `development`; set `NODE_ENV=production`
externally when deploying. Production mode also marks the session cookie `Secure`, so the API
must be served over HTTPS.

The API validates its environment at startup and fails with a safe, aggregate error message.
Validation errors never echo connection strings or credentials.

## Authentication architecture

### Credentials and onboarding

- Passwords are hashed with Argon2id (19 MiB memory, two iterations, one lane) before any
  database write. Password hashes are never returned or logged.
- Registration accepts first name, last name, email, organization name, organization slug,
  password, and confirmation. All inputs are validated with shared Zod schemas and normalized
  (trimmed email/names/slug, lowercased email).
- A single transaction creates the `User`, `Organization`, all four system `Role` records with
  their permission grants, active owner `Membership`, and initial `Session`. If any write fails,
  none are committed. The seed is idempotent and repairs missing default roles on startup.
- Duplicate emails and organization slugs return stable `409` conflicts. Email and slug
  uniqueness are also enforced by PostgreSQL constraints to close race conditions.
- Login failures for an unknown email and a wrong password return the same status, code, and
  message. Unknown-email attempts still perform a dummy Argon2 verification to reduce timing
  differences.

### Session lifecycle

- Login and registration issue a fresh 256-bit opaque token. Only its SHA-256 digest is stored
  in `sessions.tokenHash`.
- The raw token lives only in the `peoplecore_session` cookie: `HttpOnly`, `SameSite=Lax`,
  `Path=/`, `Secure` in production, and `Max-Age` bounded by the absolute session expiry.
- Every authenticated request loads the session from PostgreSQL. Expired or revoked sessions
  are rejected and the stale cookie is cleared.
- Tokens rotate automatically after `SESSION_ROTATION_HOURS` (default 12). Rotation uses a
  compare-and-swap update so concurrent requests cannot overwrite a newer token.
- Logout revokes the session row and clears the cookie. Session expiry is absolute; rotation
  does not extend it.
- Tokens are never written to `localStorage` or `sessionStorage`.
- The login limiter is keyed by client address and returns `429` with `Retry-After`. It is
  process-local; multi-instance deployments should replace it with a shared store.

### CSRF posture

The browser API is same-origin in development (Vite proxy) and is configured with an explicit
CORS origin. `SameSite=Lax` prevents the session cookie from being sent on cross-site
state-changing requests. CORS credential support is disabled when the configured origin is `*`,
so cookie-authenticated deployments must list explicit origins. Add an explicit anti-CSRF token
if the API is ever deployed cross-site.

## Roles & permissions

### Permission catalog

Permissions are global, system-defined definitions. They are grouped by module and use a
`<module>.<action>` naming convention. Roles are organization-scoped and grant permissions
through `RolePermission` rows.

| Module       | Permissions                                                                  |
| ------------ | ---------------------------------------------------------------------------- |
| Organization | `organization.view`, `organization.update`                                   |
| Members      | `members.view`, `members.manage`                                             |
| Roles        | `roles.view`, `roles.manage`                                                 |
| Employees    | `employees.view`, `employees.create`, `employees.update`, `employees.delete` |
| Attendance   | `attendance.view`, `attendance.manage`                                       |
| Leave        | `leave.view`, `leave.manage`                                                 |
| Payroll      | `payroll.view`, `payroll.manage`                                             |
| Reports      | `reports.view`                                                               |

### Default roles

Every organization receives four immutable system roles. Registration seeds them, and startup
seeding repairs any organization missing part of the baseline without duplicating grants.

| Role       | Key          | Default permissions                                                                                                        |
| ---------- | ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Owner      | `owner`      | Full catalog                                                                                                               |
| Admin      | `admin`      | `organization.view`, `organization.update`, `members.view`, `members.manage`, `roles.view`, `roles.manage`, `reports.view` |
| HR Manager | `hr_manager` | `organization.view`, `members.view`, and all employee, attendance, leave, and report permissions. Payroll is excluded.     |
| Employee   | `employee`   | `organization.view`                                                                                                        |

Custom roles are created inside one organization, may use any non-system key, and can be
renamed, re-permissioned, or deleted when no membership references them. System roles cannot be
edited or deleted through the API. Only one role may be assigned to a membership; multiple
roles per membership are not supported.

### Tenant resolution

- The tenant is always derived from the authenticated session's `activeOrganizationId` plus a
  verified `ACTIVE` membership. A browser-supplied organization identifier is never trusted.
- `POST /api/auth/organization` switches the session's active organization only after verifying
  an active membership. A non-member organization returns `404 NOT_FOUND`.
- When a selected membership is removed or suspended, the next authenticated request falls
  back to the user's first active membership, or to no organization. The repaired pointer is
  persisted on the session.
- A user with no active membership can still authenticate but cannot use organization routes;
  those return `403 FORBIDDEN` with a request to select an organization.

### Authorization rules

- Authentication is required for every organization route. A missing or expired session returns
  `401 UNAUTHENTICATED`.
- An active membership in the resolved tenant is required. A user who is not an active member
  receives `403 FORBIDDEN`.
- Every route checks a specific permission after tenant resolution. The browser uses the same
  permission list to hide unavailable navigation and actions, but the API remains authoritative.
- Resource identifiers are always queried with `organizationId` in the predicate. A member or
  role that exists in another tenant returns `404 NOT_FOUND`, preventing cross-tenant IDOR.
- Role creation and role updates restrict requested permission sets to those the actor holds.
  Assigning a role with permissions outside the actor's set returns `403
PERMISSION_ESCALATION`.
- Only an owner can assign the Owner role or change another owner's role. Custom roles that
  already grant permissions outside the actor's set are read-only to that actor.
- Removing or demoting the last active owner is rejected with `409 LAST_OWNER_PROTECTED`. The
  check locks the organization's active owner rows inside the transaction so concurrent
  requests cannot both succeed.
- Settings updates, role assignment, member removal, and role mutations are transactional and
  write their audit event in the same transaction.
- Identifiers are validated as UUIDs; malformed identifiers and payloads return `422
VALIDATION_ERROR` before any query.
- Domain conflicts return stable codes: `409 ROLE_KEY_IN_USE`, `409 ROLE_IN_USE`, `409
SYSTEM_ROLE_PROTECTED`, and `409 LAST_OWNER_PROTECTED`.

### Audit log

`AuditLog` is append-only through the application. It records the actor user, organization,
action, target type and identifier, timestamp, and a small safe metadata object. No secrets,
session tokens, or password material are stored. Recorded actions:

- `ORGANIZATION_UPDATED`
- `MEMBER_ROLE_CHANGED`
- `MEMBER_REMOVED`
- `ROLE_CREATED`
- `ROLE_UPDATED`
- `ROLE_DELETED`

There is intentionally no audit read endpoint in this phase; records are queryable directly in
the database for operations and future reporting.

## API

Base path: `/api`. Responses use a shared envelope from `packages/shared`:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "9e1651d9-...",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

Failures use:

```json
{
  "success": false,
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password."
  },
  "meta": {
    "requestId": "9e1651d9-...",
    "timestamp": "2026-01-01T12:00:00.000Z"
  }
}
```

### `POST /api/auth/register`

Creates the first user, organization, owner role, active membership, and session.

```json
{
  "firstName": "Ada",
  "lastName": "Lovelace",
  "email": "ada@example.com",
  "organizationName": "Northwind People",
  "organizationSlug": "northwind-people",
  "password": "correct horse battery staple",
  "confirmPassword": "correct horse battery staple"
}
```

Returns `201` with the safe session payload and sets the session cookie. Possible errors:
`422 VALIDATION_ERROR`, `409 EMAIL_IN_USE`, `409 ORGANIZATION_SLUG_IN_USE`.

### `POST /api/auth/login`

```json
{
  "email": "ada@example.com",
  "password": "correct horse battery staple"
}
```

Returns `200` with the same payload shape as registration and a fresh session cookie.
Invalid credentials return `401 INVALID_CREDENTIALS` with a generic message. Repeated attempts
return `429 RATE_LIMITED` and `Retry-After`.

### `POST /api/auth/logout`

Revokes the current session if present and clears the cookie. Returns `200`:

```json
{
  "success": true,
  "data": { "signedOut": true },
  "meta": { "requestId": "...", "timestamp": "..." }
}
```

Logout is idempotent; it succeeds even when no valid session is presented.

### `GET /api/auth/me`

Requires a valid session cookie. Returns the authenticated user and active memberships:

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "...",
      "email": "ada@example.com",
      "firstName": "Ada",
      "lastName": "Lovelace",
      "createdAt": "2026-01-01T12:00:00.000Z"
    },
    "memberships": [
      {
        "id": "...",
        "status": "ACTIVE",
        "joinedAt": "2026-01-01T12:00:00.000Z",
        "role": {
          "id": "...",
          "key": "owner",
          "name": "Owner",
          "permissions": ["organization.view", "organization.update"]
        },
        "organization": {
          "id": "...",
          "name": "Northwind People",
          "slug": "northwind-people"
        }
      }
    ],
    "activeOrganizationId": "..."
  },
  "meta": { "requestId": "...", "timestamp": "..." }
}
```

Missing, invalid, expired, or revoked sessions return `401 UNAUTHENTICATED`. Responses never
contain password hashes, token hashes, or raw tokens.

### `POST /api/auth/organization`

Switches the active organization on the current server-held session after verifying an active
membership. The server persists the choice, so it survives refreshes.

```json
{ "organizationId": "5f0c3c62-..." }
```

Returns `200` with the same safe session payload as `/api/auth/me`. A user who is not an active
member of the requested organization receives `404 NOT_FOUND`; malformed identifiers return
`422 VALIDATION_ERROR`.

### Organization management

All routes below require an authenticated session and an active membership in the resolved
tenant. The organization identifier is never accepted from the client.

| Method   | Path                                     | Permission            | Purpose                                  |
| -------- | ---------------------------------------- | --------------------- | ---------------------------------------- |
| `GET`    | `/api/organizations/current`             | `organization.view`   | Organization context, role, and counts   |
| `PATCH`  | `/api/organizations/current`             | `organization.update` | Update name and/or slug                  |
| `GET`    | `/api/organizations/current/members`     | `members.view`        | List memberships                         |
| `GET`    | `/api/organizations/current/members/:id` | `members.view`        | Member detail                            |
| `PATCH`  | `/api/organizations/current/members/:id` | `members.manage`      | Assign a role                            |
| `DELETE` | `/api/organizations/current/members/:id` | `members.manage`      | Remove a membership                      |
| `GET`    | `/api/organizations/current/roles`       | `roles.view`          | List roles with permission counts        |
| `POST`   | `/api/organizations/current/roles`       | `roles.manage`        | Create a custom role                     |
| `GET`    | `/api/organizations/current/roles/:id`   | `roles.view`          | Role detail with permissions             |
| `PATCH`  | `/api/organizations/current/roles/:id`   | `roles.manage`        | Update name, description, or permissions |
| `DELETE` | `/api/organizations/current/roles/:id`   | `roles.manage`        | Delete an unused custom role             |

Settings updates accept a partial payload:

```json
{ "name": "Northwind People", "slug": "northwind-people" }
```

Role assignment accepts one role identifier:

```json
{ "roleId": "d3f1c2a4-..." }
```

Role creation requires a key, a name, and a permission array. Role updates accept any subset
of `name`, `description`, and `permissions`. Permissions are normalized to catalog order and
de-duplicated.

Removal responses are explicit:

```json
{ "removed": true, "membershipId": "..." }
{ "deleted": true, "roleId": "..." }
```

Common failures:

- `403 FORBIDDEN` — missing permission, non-member, or no active organization.
- `403 PERMISSION_ESCALATION` — requested permissions exceed the actor's set.
- `404 NOT_FOUND` — member or role does not belong to the active organization.
- `409 ORGANIZATION_SLUG_IN_USE` — slug collision.
- `409 ROLE_KEY_IN_USE` — duplicate custom role key in the organization.
- `409 ROLE_IN_USE` — role still assigned to memberships.
- `409 SYSTEM_ROLE_PROTECTED` — attempted change to a system role.
- `409 LAST_OWNER_PROTECTED` — attempted removal or demotion of the last owner.
- `422 VALIDATION_ERROR` — malformed UUID, unknown permission key, or invalid payload.

### Error codes

| Code                       | Typical status | Meaning                                                 |
| -------------------------- | -------------- | ------------------------------------------------------- |
| `VALIDATION_ERROR`         | 422            | Shared Zod validation failed                            |
| `BAD_REQUEST`              | 400            | Malformed JSON or request                               |
| `UNAUTHENTICATED`          | 401            | Missing, expired, or revoked session                    |
| `FORBIDDEN`                | 403            | Missing permission, membership, or active organization  |
| `PERMISSION_ESCALATION`    | 403            | Requested permissions exceed the actor's set            |
| `INVALID_CREDENTIALS`      | 401            | Generic email/password failure                          |
| `EMAIL_IN_USE`             | 409            | Email already belongs to an account                     |
| `ORGANIZATION_SLUG_IN_USE` | 409            | Organization slug already exists                        |
| `ROLE_KEY_IN_USE`          | 409            | Role key already exists in the organization             |
| `ROLE_IN_USE`              | 409            | Role is still assigned to memberships                   |
| `SYSTEM_ROLE_PROTECTED`    | 409            | System role cannot be changed or deleted                |
| `LAST_OWNER_PROTECTED`     | 409            | Last active owner cannot be removed or demoted          |
| `RATE_LIMITED`             | 429            | Login rate limit exceeded                               |
| `NOT_FOUND`                | 404            | Route, member, or role not found in the resolved tenant |
| `SERVICE_NOT_READY`        | 503            | Readiness check failed                                  |
| `INTERNAL_ERROR`           | 500            | Safe unexpected-error response                          |

### Operational behavior

- Every response carries `X-Request-Id`. Valid caller-supplied IDs are preserved; otherwise a
  UUID is generated.
- API responses are marked `Cache-Control: no-store`.
- CORS is restricted to configured origins with credentials enabled for explicit origins.
- Request logs are structured JSON via Pino. Health and readiness probes are excluded from
  access logs. Request bodies, authorization headers, cookies, passwords, and tokens are never
  serialized into logs.
- `SIGINT`/`SIGTERM` stop accepting connections, close idle connections, disconnect Prisma, and
  force-exit only after `SHUTDOWN_TIMEOUT_MS`.

## Database schema

Schema: `apps/server/prisma/schema.prisma`. Connection URLs live in `prisma.config.ts`, as
required by Prisma 7.

| Model              | Purpose                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `Organization`     | Tenant boundary. Unique slug, timestamps.                                                              |
| `User`             | Global identity with unique email, names, and Argon2id `passwordHash`.                                 |
| `Session`          | Server-held session: unique token hash, expiry, rotation, revocation, client metadata, active tenant.  |
| `Membership`       | Connects a `User` to an `Organization`; unique per `(organizationId, userId)`; one optional role.      |
| `Role`             | Organization-scoped role definition; unique per `(organizationId, key)`; system or custom.             |
| `Permission`       | Global permission definition keyed by the catalog key.                                                 |
| `RolePermission`   | Join table granting a permission to a role; unique per `(roleId, permissionId)`.                       |
| `AuditLog`         | Append-only record of sensitive organization actions with actor, target, timestamp, and safe metadata. |
| `MembershipStatus` | `INVITED`, `ACTIVE`, `SUSPENDED`.                                                                      |

Design decisions:

- Identity and tenancy are separate: one user can hold memberships in multiple organizations.
- Authentication responses expose active memberships only. Bearer tokens never appear in
  domain tables; only SHA-256 digests are stored in `sessions`.
- Session deletes cascade with the owning user. Indexes cover user sessions and expiry
  cleanup.
- `sessions.activeOrganizationId` references an organization with `ON DELETE SET NULL`, so a
  removed organization cannot break session restoration.
- `memberships.roleId` references an organization-scoped role. Role deletion is restricted
  while memberships reference it; the API enforces the same rule with `ROLE_IN_USE`.
- Permissions are global definitions. Roles grant them through `role_permissions`, and role
  deletion cascades its grants. The catalog is seeded idempotently from shared contracts.
- System roles are marked with `isSystem`; the API rejects edits and deletes for them and
  rejects custom role keys that collide with system keys.
- Audit rows are written only by the application in the same transaction as the mutation.
- Timestamps use `timestamptz(3)`; IDs are database-generated UUIDs (`gen_random_uuid()`).
- The Phase 2 migration adds `passwordHash` safely for legacy rows by assigning an unusable
  placeholder before enforcing `NOT NULL`. Phase 1 had no account-creation path, so such rows
  are not expected; any legacy user would need a future password-reset flow.

## Frontend

Routes:

| Route                                 | Access         | Purpose                                                         |
| ------------------------------------- | -------------- | --------------------------------------------------------------- |
| `/login`                              | Public only    | Sign in, password visibility toggle, generic errors             |
| `/register`                           | Public only    | Create account, organization, roles, and owner membership       |
| `/`                                   | Authenticated  | Overview with live readiness, active role, and access summary   |
| `/people`                             | Authenticated  | Placeholder for the future employee directory                   |
| `/organization`                       | Authenticated  | Organization overview, access snapshot, and counts              |
| `/organization/settings`              | Authenticated  | Organization identity; editable with `organization.update`      |
| `/organization/members`               | `members.view` | Member directory with search                                    |
| `/organization/members/:membershipId` | `members.view` | Member detail, effective permissions, role assignment, removal  |
| `/organization/roles`                 | `roles.view`   | System and custom role catalog                                  |
| `/organization/roles/new`             | `roles.manage` | Create a custom role with the permission editor                 |
| `/organization/roles/:roleId`         | `roles.view`   | Role detail; editable with `roles.manage` and sufficient access |
| `/design`                             | Authenticated  | Living design-system reference                                  |
| `*`                                   | Authenticated  | Branded 404                                                     |

Behavior:

- The auth provider restores the session by calling `/api/auth/me` on load, so refresh keeps
  the user signed in and preserves the active organization.
- The active membership is derived from `activeOrganizationId`; its role permissions drive
  navigation filtering and action visibility.
- Users with more than one active membership get an organization switcher in the topbar. The
  server persists the switch, and organization-scoped screens reload in the new tenant.
- Unauthenticated visits to protected routes redirect to `/login` and preserve the intended
  internal path for post-login navigation.
- Authenticated visits to `/login` or `/register` redirect into the workspace.
- Login and registration validate with the same shared Zod schemas as the API, show inline
  field errors, and map API conflicts back to the relevant field.
- Organization settings, member, and role screens have distinct loading, empty, and error
  states with retry actions.
- Role assignment disables roles the actor cannot grant and explains why. The permission
  editor disables permissions outside the actor's set and provides per-module select-all.
- Destructive actions (member removal, role deletion) require confirmation, display server
  failures inside the dialog, and report success through an accessible toast.
- Route-level permission gates are a convenience only; the API re-checks every action.
- Logout revokes the server session, clears the local auth state, and returns to `/login`.
- The shell displays the active organization, signed-in user, and a sign-out action.
- Auth tokens are never placed in `localStorage` or `sessionStorage`.

Visual direction:

- Self-hosted **Newsreader** (editorial display) and **Manrope** (interface) fonts.
- Warm bone canvas, deep ink navigation, clay signal color, sage/brass accents.
- Split editorial auth layout with numbered security notes; the same sharp rules and restrained
  geometry as the application shell.
- Responsive layouts, skip link, visible focus states, reduced-motion support, semantic
  headings, labelled controls, and `aria-live` error regions.

## Verification

Apply migrations to the database used by the tests, then run:

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run test
npm run db:validate
npm run build
```

Or run everything after migrations:

```powershell
npm run verify
```

Auth and organization integration tests use `TEST_DATABASE_URL` when set, otherwise
`DATABASE_URL`. They are skipped when neither is configured; CI provides PostgreSQL 17 and
applies migrations before running the suite. Server test files run serially because they share
one database and reset tenant tables between cases.

Coverage includes:

- Registration and login, duplicate email/slug handling, password hashing, session
  persistence, expiry, revocation, rotation, logout invalidation, rate limiting, cookie
  attributes, and unauthenticated rejection.
- Default role seeding and the owner's full permission catalog.
- Organization settings updates, slug conflicts, and audit creation.
- Member listing/detail, role assignment, and removal.
- Custom role creation, permission updates, key conflicts, and deletion rules.
- Non-member and cross-tenant access returning `403`/`404` without leaking records.
- Permission escalation attempts, owner-only role assignment, and system-role protection.
- Last-owner protection under demotion and removal.
- Inactive memberships, organization switching, and stale-context repair.
- Transactional consistency of mutations and their audit events.
- Frontend permission grouping, escalation checks, role-key derivation, navigation filtering,
  and API error mapping.

### API smoke test

With the API running and the database migrated:

```powershell
$body = @{
  firstName = 'Ada'
  lastName = 'Lovelace'
  email = 'ada@example.com'
  organizationName = 'Northwind People'
  organizationSlug = 'northwind-people'
  password = 'correct horse battery staple'
  confirmPassword = 'correct horse battery staple'
} | ConvertTo-Json

# Register and persist the HTTP-only cookie in a session object
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/auth/register `
  -ContentType 'application/json' -Body $body -WebSession $session

# Restore the authenticated user
Invoke-RestMethod -Uri http://localhost:4000/api/auth/me -WebSession $session

# Organization context, members, and roles
Invoke-RestMethod -Uri http://localhost:4000/api/organizations/current -WebSession $session
Invoke-RestMethod -Uri http://localhost:4000/api/organizations/current/members -WebSession $session
Invoke-RestMethod -Uri http://localhost:4000/api/organizations/current/roles -WebSession $session

# Update settings (requires organization.update)
Invoke-RestMethod -Method Patch -Uri http://localhost:4000/api/organizations/current `
  -ContentType 'application/json' -Body '{"name":"Northwind People Group"}' -WebSession $session

# Revoke the session
Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/auth/logout -WebSession $session
```

### Manual browser walkthrough

1. Start PostgreSQL, apply migrations, and run `npm run dev`.
2. Open <http://localhost:5173/register>.
3. Create an account and organization. Confirm you land on the overview, the sidebar shows the
   organization name/slug, and the topbar shows your name.
4. Refresh the page. Confirm the session is restored without signing in again.
5. Open DevTools → Application → Cookies. Confirm `peoplecore_session` is `HttpOnly`,
   `SameSite=Lax`, `Path=/`, and absent from `localStorage`/`sessionStorage`.
6. Visit `/login` while signed in. Confirm you are redirected into the workspace.
7. Open **Organization**. Confirm the overview shows the slug, member/role/owner counts, and
   your role's permissions.
8. Open **Settings**, rename the organization, and save. Confirm the header updates and a
   success toast appears.
9. Open **Members**. Confirm the owner membership is listed and search filters by name, email,
   or role. Open your own membership and confirm removal is disabled.
10. Open **Roles**. Confirm Owner, Admin, HR Manager, and Employee are marked as system roles.
    Open Owner and confirm it is read-only.
11. Create a custom role with a subset of your permissions. Confirm the editor blocks
    permissions your role does not hold.
12. Assign the custom role to the owner membership, then remove it again. The last owner must
    never be demoted or removed; the API returns `LAST_OWNER_PROTECTED` if attempted.
13. Create a second account and organization in a private window. Sign in as the first owner and
    attempt to open a member or role identifier from the other organization by URL. Confirm a
    `404` screen rather than leaked data.
14. Use the organization switcher on an account with two active memberships. Confirm the active
    organization changes and organization screens reload in the new tenant.
15. Sign out. Confirm you return to `/login`, `/` redirects back to `/login`, and the cookie is
    cleared.
16. Sign in with the same credentials. Confirm success. Try a wrong password and an unknown
    email; both must show the same generic message.
17. Attempt registration with the same email or slug; confirm the field-level conflict.
18. Set `LOGIN_RATE_LIMIT_MAX=2` and restart the API. After two failed logins, the next attempt
    must return `429` with `Retry-After`. Restore the setting afterward.
19. In production (`NODE_ENV=production`, HTTPS), confirm the cookie has the `Secure` attribute.

## Phase 3 boundaries

Out of scope by design:

- Employee records and CRUD, attendance, leave, payroll, documents, and notifications.
- Invitations, invitation acceptance, email verification, and email delivery.
- Multiple simultaneous roles per membership. Memberships carry one role.
- Organization creation or deletion from the management UI; onboarding creates the first
  organization, and role deletion is limited to unused custom roles.
- Audit-log read/export APIs and retention automation.
- Password reset, MFA, SSO, and active-session/device management UI.
- Shared rate-limit storage for multi-instance deployments.
- Cross-site API deployment without an additional CSRF mechanism.

The placeholder route and labels make these boundaries explicit rather than simulating
functionality that does not exist.

## Repository hygiene

- `.env`, generated Prisma output, and all build output are ignored.
- `package-lock.json` and migrations are committed.
- The only credentials in the repository are explicitly disposable local Compose defaults in
  `.env.example` and CI. No production secrets are committed.
