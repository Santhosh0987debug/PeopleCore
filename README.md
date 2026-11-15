# PeopleCore

A production-oriented, multi-tenant HRMS platform built as an npm-workspaces monorepo.

**Status: Phase 2 — Authentication & Session Management.** Phase 1 established the
application shell, contracts, data model, tooling, and design language. Phase 2 adds secure
accounts, organization onboarding, database-backed sessions, and authenticated application
routes. RBAC enforcement, invitations, and HR workflows remain intentionally out of scope.

---

## What is implemented

- A strict TypeScript monorepo with independently runnable web and API applications.
- A React application shell with responsive navigation, protected routes, session restoration,
  and a distinctive warm bone/ink/clay/sage/brass visual system.
- Email/password registration and login with Argon2id password hashing.
- Transactional onboarding that creates a `User`, `Organization`, owner `Role`, and active
  `Membership` in one database transaction.
- Server-held sessions with opaque 256-bit tokens, SHA-256 token hashes at rest, expiry,
  revocation, and rotation.
- HTTP-only, SameSite=Lax session cookies that become Secure when `NODE_ENV=production`.
- Login rate limiting, generic credential failures, centralized errors, and no sensitive
  credential or session data in API responses or request logs.
- A Prisma 7 schema and committed PostgreSQL migrations for organizations, users, credentials,
  memberships, roles, and sessions.
- Shared TypeScript types and Zod contracts for auth inputs and safe auth responses.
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
│   │   │   ├── lib/            # Logger and timeout utilities
│   │   │   ├── middleware/     # Request ID, auth, rate limit, errors, 404
│   │   │   ├── routes/         # Health, readiness, and auth routes
│   │   │   ├── app.ts          # Express application factory
│   │   │   └── index.ts        # Bootstrap + graceful shutdown
│   │   └── test/               # Health and auth integration tests
│   └── web/                    # React application
│       ├── public/
│       └── src/
│           ├── auth/           # Provider, hooks, guards
│           ├── components/     # Shell, auth forms, UI primitives
│           ├── content/        # Planned-page content
│           ├── hooks/          # System status polling
│           ├── lib/            # API client, auth errors, navigation
│           └── pages/          # Auth, overview, placeholders, design, 404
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
- A single transaction creates the `User`, `Organization`, system `owner` `Role`, active
  `Membership`, and initial `Session`. If any write fails, none are committed.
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
        "role": { "id": "...", "key": "owner", "name": "Owner" },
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

### Error codes

| Code                       | Typical status | Meaning                              |
| -------------------------- | -------------- | ------------------------------------ |
| `VALIDATION_ERROR`         | 422            | Shared Zod validation failed         |
| `BAD_REQUEST`              | 400            | Malformed JSON or request            |
| `UNAUTHENTICATED`          | 401            | Missing, expired, or revoked session |
| `INVALID_CREDENTIALS`      | 401            | Generic email/password failure       |
| `EMAIL_IN_USE`             | 409            | Email already belongs to an account  |
| `ORGANIZATION_SLUG_IN_USE` | 409            | Organization slug already exists     |
| `RATE_LIMITED`             | 429            | Login rate limit exceeded            |
| `NOT_FOUND`                | 404            | Route not found                      |
| `SERVICE_NOT_READY`        | 503            | Readiness check failed               |
| `INTERNAL_ERROR`           | 500            | Safe unexpected-error response       |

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

| Model              | Purpose                                                                                |
| ------------------ | -------------------------------------------------------------------------------------- |
| `Organization`     | Tenant boundary. Unique slug, timestamps.                                              |
| `User`             | Global identity with unique email, names, and Argon2id `passwordHash`.                 |
| `Session`          | Server-held session: unique token hash, expiry, rotation, revocation, client metadata. |
| `Membership`       | Connects a `User` to an `Organization`; unique per `(organizationId, userId)`.         |
| `Role`             | Organization-scoped role definition; unique per `(organizationId, key)`.               |
| `MembershipStatus` | `INVITED`, `ACTIVE`, `SUSPENDED`.                                                      |

Design decisions:

- Identity and tenancy are separate: one user can hold memberships in multiple organizations.
- Authentication responses expose active memberships only. Bearer tokens never appear in
  domain tables; only SHA-256 digests are stored in `sessions`.
- Session deletes cascade with the owning user. Indexes cover user sessions and expiry
  cleanup.
- Timestamps use `timestamptz(3)`; IDs are database-generated UUIDs (`gen_random_uuid()`).
- The Phase 2 migration adds `passwordHash` safely for legacy rows by assigning an unusable
  placeholder before enforcing `NOT NULL`. Phase 1 had no account-creation path, so such rows
  are not expected; any legacy user would need a future password-reset flow.
- Roles exist structurally and registration assigns the system owner role. **No permission
  checks are enforced.** RBAC belongs to a later phase.

## Frontend

Routes:

| Route           | Access        | Purpose                                                 |
| --------------- | ------------- | ------------------------------------------------------- |
| `/login`        | Public only   | Sign in, password visibility toggle, generic errors     |
| `/register`     | Public only   | Create account, organization, and owner membership      |
| `/`             | Authenticated | Overview with live API/database readiness and workspace |
| `/people`       | Authenticated | Placeholder for the future people directory             |
| `/organization` | Authenticated | Placeholder for future organization administration      |
| `/design`       | Authenticated | Living design-system reference                          |
| `*`             | Authenticated | Branded 404                                             |

Behavior:

- The auth provider restores the session by calling `/api/auth/me` on load, so refresh keeps
  the user signed in.
- Unauthenticated visits to protected routes redirect to `/login` and preserve the intended
  internal path for post-login navigation.
- Authenticated visits to `/login` or `/register` redirect into the workspace.
- Login and registration validate with the same shared Zod schemas as the API, show inline
  field errors, and map API conflicts back to the relevant field.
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

Auth integration tests use `TEST_DATABASE_URL` when set, otherwise `DATABASE_URL`. They are
skipped when neither is configured; CI provides PostgreSQL 17 and applies migrations before
running the suite. The tests cover registration and login, duplicate email/slug handling,
password hashing, session persistence, expiry, revocation, rotation, logout invalidation,
unauthenticated rejection, authenticated retrieval, organization/membership consistency,
rate limiting, and cookie attributes.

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
7. Click **Sign out**. Confirm you return to `/login`, `/` redirects back to `/login`, and the
   cookie is cleared.
8. Sign in with the same credentials. Confirm success. Try a wrong password and an unknown
   email; both must show the same generic message.
9. Attempt registration with the same email or slug; confirm the field-level conflict.
10. Set `LOGIN_RATE_LIMIT_MAX=2` and restart the API. After two failed logins, the next attempt
    must return `429` with `Retry-After`. Restore the setting afterward.
11. In production (`NODE_ENV=production`, HTTPS), confirm the cookie has the `Secure` attribute.

## Phase 2 boundaries

Out of scope by design:

- Full RBAC enforcement, permission checks, and role administration.
- Invitations, employee records, attendance, leave, payroll, documents, and notifications.
- Email verification, password reset, MFA, and email delivery.
- Active-session/device management UI and audit-log export.
- Shared rate-limit storage for multi-instance deployments.
- Cross-site API deployment without an additional CSRF mechanism.

The placeholder routes and labels make these boundaries explicit rather than simulating
functionality that does not exist.

## Repository hygiene

- `.env`, generated Prisma output, and all build output are ignored.
- `package-lock.json` and migrations are committed.
- The only credentials in the repository are explicitly disposable local Compose defaults in
  `.env.example` and CI. No production secrets are committed.
