# PeopleCore

A production-oriented, multi-tenant HRMS platform built as an npm-workspaces monorepo.

**Status: Phase 7 — Payroll Management.** Phase 1 established the application shell, contracts,
data model, tooling, and design language. Phase 2 added secure accounts, organization onboarding,
database-backed sessions, and authenticated routes. Phase 3 added a system permission catalog,
organization-scoped roles, member and role administration, tenant switching, and an append-only
audit log. Phase 4 added employee records, the employee directory and profiles, department and
job-title management, reporting lines, and the soft termination/restore lifecycle. Phase 5 added
organization-local attendance, self-service check-in/check-out, effective-dated work schedules,
schedule assignments, holidays, a configurable attendance policy, a centralized rules engine, and
an audited correction workflow. Phase 6 added leave types, leave policies, effective-dated policy
assignments, an append-only leave ledger and derived balances, leave requests with calculations
and approval workflows, cancellation approval and reversal, attendance integration, self-service
and management screens, and leave reports. Phase 7 adds configurable payroll policy, salary
structures, effective-dated employee compensation revisions, payroll periods and runs with a
centralized decimal-safe calculation engine, immutable finalized payroll snapshots, review and
approval workflows with payment tracking and audited adjustments/reversals, employee and
administrative payslips with print/PDF export, and payroll reports. Invitations, documents,
performance, recruitment, biometrics, geofencing, external calendar and messaging integrations,
automatic accrual/payroll schedulers, bank/payment gateway integration, and statutory tax filing
remain intentionally out of scope.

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
  memberships, roles, permissions, role grants, sessions, departments, job titles, employees,
  employee numbering, attendance, leave, payroll, and audit events.
- System-defined permission catalog covering 41 permissions across organization, member, role,
  employee, department, job-title, attendance, leave, payroll, compensation, and reporting
  modules.
- Organization-scoped roles with an immutable system baseline (Owner, Admin, HR Manager,
  Employee) plus editable custom roles.
- Tenant-scoped organization settings, member directory and detail, role assignment, member
  removal, role management, and a permission editor.
- Tenant-scoped employee records with server-generated `EMP-0001` numbers, required department
  and job title, optional reporting manager and login link, employment type/status, joining and
  end dates, work location, and created-by/updated-by attribution.
- Employee directory with tenant-scoped search, structural and lifecycle filters, stable sorting,
  and pagination.
- Organization-local attendance with an IANA organization time zone, self-service check-in and
  check-out, admin-created records, and one record per employee per organization-local date.
- A centralized attendance rules engine for grace-period lateness, break-adjusted worked minutes,
  full/half-day thresholds, missing checkout, duplicate check-in, invalid checkout, effective
  schedule lookup, holidays, and weekly offs.
- Effective-dated work schedules with working days, start/end times, break and grace minutes, an
  assignment history, safe activation/deactivation, and no retrospective recalculation.
- Organization-scoped holidays with optional department scope and duplicate-date protection, plus
  a configurable attendance policy (full-day, half-day, and non-working-day self check-in).
- An audited correction workflow: request with a required reason, review, approve or reject,
  retained original values, transactional application through the rules engine, and self-approval
  protection.
- Attendance-specific permissions (`attendance.view`, `attendance.manage`,
  `attendance.self_check_in`, `attendance.self_view`) and leave-specific permissions
  (`leave.view`, `leave.manage`, `leave.types.manage`, `leave.policies.manage`,
  `leave.balances.view`, `leave.balances.adjust`, `leave.requests.view`,
  `leave.requests.create`, `leave.requests.approve`, `leave.requests.cancel`,
  `leave.reports.view`, `leave.self_view`, `leave.self_request`) seeded idempotently with the
  default roles.
- Attendance API, dashboard, daily table, employee history, schedule directory/editor, assignment
  management, holiday calendar, correction inbox/detail, and policy settings in the web app.
- Tenant-scoped leave types, policies, and effective-dated policy assignments with overlap,
  applicability, employment-date, and effective-date validation.
- An append-only leave balance ledger with manual opening, grant, adjustment, and carry-forward
  entries, compensating reversal entries, derived balance projections, and no automatic accrual
  scheduler.
- Leave request calculations that exclude organization and department holidays and schedule weekly
  offs, support organization time zones, half-days, configurable leave years, employment
  boundaries, consecutive-day limits, duplicate/overlap rejection, and balance sufficiency checks.
- Explicit leave request transitions (`DRAFT`, `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`),
  reviewer history, self-approval protection, cancellation requests requiring approval when the
  policy demands it, and ledger reversal with safe attendance cleanup on approved cancellations.
- Attendance integration that creates `ON_LEAVE` rows only where no record exists, never overwrites
  check-in/check-out data or corrections, and flags existing records as conflicts.
- Leave self-service (balances, requests, live preview, history, cancellation) and management
  screens (overview, inbox, requests, employee balances, types, policies, assignments, reports).
- An organization payroll policy controlling currency, precision, rounding mode, frequency, pay
  basis, fixed-month days, and absence/late/unpaid-leave deduction switches. No statutory rates,
  slabs, or tax rules are hardcoded.
- Salary structures with ordered earning and deduction components (`FIXED` or `PERCENTAGE`
  against basic or gross earnings), employment-type applicability, proration flags, effective
  dates, activation/deactivation, and usage protection once assigned to compensation.
- Employee compensation assignments with monthly salary, effective dates, automatic revision
  numbering and prior-revision closing, overlap and employment-boundary protection, active
  employee selection, and restricted read access.
- Payroll periods and runs with duplicate/overlap prevention, employee exclusion/inclusion with
  reasons, calculation preview validation, concurrency-safe processing/recalculation, immutable
  approval snapshots, payment-status tracking, cancellation safeguards, and granular review.
- A centralized deterministic calculation engine using BigInt decimal arithmetic, segment-based
  proration for joiners/leavers and mid-period revisions, attendance and approved-leave
  integration, unpaid-leave/half-day/absence deduction de-duplication per date, configurable late
  occurrence blocks, policy rounding, warnings, and historical snapshots.
- Explicit audited payroll adjustments and reversals against finalized runs, with deduction
  guards that keep adjusted net pay non-negative.
- Administrative and self-service payslips with an immutable snapshot per finalized employee,
  print-friendly HTML and downloadable PDF output, and permission-checked payroll reports
  (summary, employee, department, component, payment status, and period comparison) with filters
  and pagination.
- Payroll-specific permissions (`payroll.view`, `payroll.manage`, `payroll.process`,
  `payroll.review`, `payroll.approve`, `payroll.pay`, `payroll.reports.view`,
  `payroll.self_view`, `salary_structures.manage`, `employee_compensation.view`,
  `employee_compensation.manage`). Owner receives them all; Admin and HR Manager receive none by
  default; Employee receives `payroll.self_view`.
- Payroll web workspace covering policy, salary structures, compensations, runs and run detail,
  payslips, self payslips, and reports with loading/empty/error states and confirmation dialogs.
- Department and job-title directories with create, update, activate, and deactivate operations.
  Deactivation is blocked while non-terminated employees reference the record; history is
  preserved rather than deleted.
- A soft termination lifecycle: terminated employees remain readable with history intact,
  become read-only, release any department-head assignment, and can be restored once their
  department and job title are active again.
- Server-enforced authorization on every organization endpoint. Non-members receive `403`,
  cross-tenant resource identifiers receive `404`, and actors cannot grant permissions they do
  not hold.
- Last-owner protection using a transaction with a row lock; concurrent demotions cannot leave
  an organization without an owner.
- An append-only audit trail for settings changes, member role changes, member removals, role
  create/update/delete operations, all Phase 4 employee, department, and job-title actions, all
  Phase 5 attendance, correction, schedule, assignment, holiday, and policy actions, all Phase 6
  leave type, policy, assignment, balance, request, cancellation, and decision actions, and all
  Phase 7 payroll policy, salary structure, compensation, period, run, exclusion, review,
  approval, rejection, cancellation, payment, adjustment, and reversal actions.
- Shared TypeScript types and Zod contracts for auth inputs, organization management payloads,
  people-domain inputs and responses, attendance inputs/queries/projections, leave inputs, queries,
  calculations, reports and projections, payroll inputs, calculations, snapshots, payslips,
  reports, permission keys, and safe response projections.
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
│   │   │   ├── attendance/     # Rules engine, attendance, schedules, holidays, corrections
│   │   │   ├── auth/           # Hashing, tokens, sessions, auth service
│   │   │   ├── config/         # Environment loading + validation
│   │   │   ├── db/             # Prisma client and PostgreSQL adapter
│   │   │   ├── http/           # API errors and response helpers
│   │   │   ├── leave/          # Leave types, policies, balances, requests, reports
│   │   │   ├── lib/            # Logger, timeout, Prisma error helpers
│   │   │   ├── middleware/     # Request ID, auth, tenant, rate limit, errors, 404
│   │   │   ├── payroll/        # Payroll policy, structures, pay, calculation, payslips, reports
│   │   │   ├── people/         # Employee, department, and job-title services
│   │   │   ├── rbac/           # Seed, authorization, organization service, audit
│   │   │   ├── routes/         # Health, auth, organization, people, attendance, leave, payroll
│   │   │   ├── app.ts          # Express application factory
│   │   │   └── index.ts        # Bootstrap + graceful shutdown
│   │   └── test/               # Health, auth, env, organization, people, attendance, leave, payroll tests
│   └── web/                    # React application
│       ├── public/
│       └── src/
│           ├── auth/           # Provider, hooks, guards
│           ├── components/     # Shell, forms, people/attendance/leave/payroll UI, primitives
│           ├── content/        # Planned-page content
│           ├── hooks/          # System status polling
│           ├── lib/            # API clients, errors, permissions, navigation, domain helpers
│           └── pages/          # Auth, overview, organization, people, attendance, leave, payroll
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

| Module       | Permissions                                                                                                                                                                                                                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organization | `organization.view`, `organization.update`                                                                                                                                                                                                                                                    |
| Members      | `members.view`, `members.manage`                                                                                                                                                                                                                                                              |
| Roles        | `roles.view`, `roles.manage`                                                                                                                                                                                                                                                                  |
| Employees    | `employees.view`, `employees.create`, `employees.update`, `employees.delete`                                                                                                                                                                                                                  |
| Departments  | `departments.manage`                                                                                                                                                                                                                                                                          |
| Job titles   | `job_titles.manage`                                                                                                                                                                                                                                                                           |
| Attendance   | `attendance.view`, `attendance.manage`, `attendance.self_check_in`, `attendance.self_view`                                                                                                                                                                                                    |
| Leave        | `leave.view`, `leave.manage`, `leave.types.manage`, `leave.policies.manage`, `leave.balances.view`, `leave.balances.adjust`, `leave.requests.view`, `leave.requests.create`, `leave.requests.approve`, `leave.requests.cancel`, `leave.reports.view`, `leave.self_view`, `leave.self_request` |
| Payroll      | `payroll.view`, `payroll.manage`, `payroll.process`, `payroll.review`, `payroll.approve`, `payroll.pay`, `payroll.reports.view`, `payroll.self_view`, `salary_structures.manage`, `employee_compensation.view`, `employee_compensation.manage`                                                |
| Reports      | `reports.view`                                                                                                                                                                                                                                                                                |

### Default roles

Every organization receives four immutable system roles. Registration seeds them, and startup
seeding repairs any organization missing part of the baseline without duplicating grants.

| Role       | Key          | Default permissions                                                                                                                                                                                                                                                                  |
| ---------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Owner      | `owner`      | Full catalog (all 41 permissions, including payroll)                                                                                                                                                                                                                                 |
| Admin      | `admin`      | `organization.view`, `organization.update`, `members.view`, `members.manage`, `roles.view`, `roles.manage`, `employees.view`, `departments.manage`, `job_titles.manage`, `attendance.self_check_in`, `attendance.self_view`, `leave.self_view`, `leave.self_request`, `reports.view` |
| HR Manager | `hr_manager` | `organization.view`, `members.view`, all employee permissions, `departments.manage`, `job_titles.manage`, all attendance permissions, all leave permissions, and `reports.view`. No payroll permissions.                                                                             |
| Employee   | `employee`   | `organization.view`, `attendance.self_check_in`, `attendance.self_view`, `leave.self_view`, `leave.self_request`, `payroll.self_view`                                                                                                                                                |

Payroll access is never implied by HR or Admin membership: Owner receives all payroll permissions
through the baseline, while Admin and HR Manager have no payroll permission by default and
Employee only has own-payslip self-service (`payroll.self_view`). Additional payroll capabilities
require a custom role (created and assigned by an actor holding those permissions). Payroll
configuration and administration routes are permission-checked individually (`payroll.manage`,
`salary_structures.manage`, `employee_compensation.manage`, `payroll.process`, `payroll.review`,
`payroll.approve`, `payroll.pay`, `payroll.reports.view`, `payroll.self_view`); a role with only
`payroll.reports.view` can read reports and the policy but cannot list runs, periods, or payslips.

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

### Employee management rules

- Every employee belongs to exactly one organization. `(organizationId, employeeNumber)` and
  `(organizationId, workEmail)` are unique; work email is normalized to lower case. A given login
  can be linked to at most one employee in an organization.
- Employee numbers are generated server-side as `EMP-0001` from an atomic per-organization
  counter inside the creation transaction. The client cannot choose a number. A unique-constraint
  race surfaces as `409 EMPLOYEE_NUMBER_CONFLICT` and can be retried safely.
- A department and job title are required on create and update. Both must belong to the active
  organization and be active. Cross-tenant or unknown identifiers return `404 NOT_FOUND`;
  inactive structure returns `409 EMPLOYEE_DEPARTMENT_INACTIVE` or `409
EMPLOYEE_JOB_TITLE_INACTIVE`.
- The reporting manager must be a non-terminated employee in the same organization. Self-reporting
  returns `409 EMPLOYEE_SELF_MANAGER`; a cycle in the reporting line returns `409
EMPLOYEE_MANAGER_CYCLE`; a terminated manager returns `409 EMPLOYEE_MANAGER_INACTIVE`.
- The optional linked user must hold an active membership in the same organization. Invalid links
  return `409 EMPLOYEE_USER_INVALID`; an existing link elsewhere yields the same conflict.
- Joining date is required. An employment end date cannot precede the joining date (`409
EMPLOYEE_DATE_RANGE_INVALID`). Termination defaults the end date to the current local date.
- Manager-line and structural writes take a transaction-scoped PostgreSQL advisory lock scoped to
  the organization. This serializes concurrent restructuring and numbering so cycle and
  deactivation checks cannot interleave into an invalid state.
- Termination is soft. It sets `status = TERMINATED`, stores the end date, preserves the record
  and history, and clears any `headEmployeeId` references to the terminated employee. The employee
  keeps their reporting-manager reference. Terminated records are read-only: create/update
  attempts return `409 EMPLOYEE_TERMINATED_READ_ONLY`; repeated termination returns `409
EMPLOYEE_TERMINATED`.
- Restore requires a currently terminated employee and an active department and job title. It
  clears the end date, sets the status to `ACTIVE`, and clears a manager reference if that manager
  is now terminated. Restoring an active employee returns `409 EMPLOYEE_NOT_TERMINATED`.
- Departments and job titles are never deleted. Deactivation is blocked while any non-terminated
  employee references the record (`409 DEPARTMENT_IN_USE` / `409 JOB_TITLE_IN_USE`); terminated
  historical references remain valid. Reactivation requires no employee changes.
- Department heads must be non-terminated employees in the same organization. A department may
  exist with no head.
- All employee, department, and job-title mutations write their audit event in the same database
  transaction as the change, so a failed write leaves neither the record nor the audit event.

### Attendance management rules

- Every organization has an IANA `timezone` (default `UTC`) that defines its business calendar.
  Attendance stores `attendanceDate` as a PostgreSQL `date` in that organization-local calendar
  and all actual check-in/check-out instants as UTC `timestamptz(3)` values. The schedule's own
  time zone is used to interpret its wall-clock start/end times and to derive weekly offs; the
  organization time zone defines the attendance date boundary and date filters.
- Attendance statuses are `PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`, `ON_LEAVE`, `HOLIDAY`, and
  `WEEKLY_OFF`. Sources are `WEB`, `ADMIN`, and `IMPORT`; only `WEB` and `ADMIN` are created by
  this phase's endpoints. `ABSENT` is reserved for administrative or imported no-show records and
  is never derived from a completed check-in/check-out pair.
- A unique constraint on `(organizationId, employeeId, attendanceDate)` enforces one record per
  employee per organization-local date. Check-in and check-out run under a transaction-scoped
  organization advisory lock, so concurrent duplicate attempts resolve to one success and one
  stable `409` conflict rather than two records.
- Self check-in requires a linked employee profile with an active organization membership and an
  `ACTIVE` or `ON_LEAVE` employment status. It is rejected for terminated employees, before the
  joining date, after the employment end date, without an effective schedule, on holidays and
  weekly offs unless the policy allows it, and when an open record already exists. Cross-tenant
  employee or schedule identifiers return `404`/`409` without leaking records.
- A check-in creates an open record and derives `PRESENT` or `LATE` from the schedule's local
  start time plus its grace period. Check-out requires an existing check-in, must be later than
  the check-in, and derives worked minutes as elapsed minutes minus the configured break (clipped
  at zero). A completed day below the full-day threshold is `HALF_DAY`; a completed day at or
  above the threshold is `PRESENT`, promoted to `LATE` when applicable. A missing checkout leaves
  the record open with zero worked minutes and no status rewrite.
- Work schedules define a name, IANA time zone, working weekdays, start/end wall-clock times,
  break minutes, grace minutes, and an active flag. Schedule names are unique per organization.
  Schedule edits affect future calculations only; existing attendance records keep their stored
  minutes, status, and schedule reference.
- Schedule assignments are effective-dated. `effectiveFrom` and `effectiveTo` are inclusive
  organization-local dates; an open-ended assignment has no end date. Assignments may not overlap
  for one employee, may not start before the joining date, and may not extend beyond the
  employment end date. Terminated employees cannot receive new assignments. Partial unique
  indexes guarantee at most one open assignment per employee.
- A schedule can be deactivated only when it has no current or future assignments; historical
  assignments and attendance remain readable. Deactivation never recalculates history, and an
  inactive schedule cannot receive new assignments.
- Holidays are organization-scoped calendar dates with a name, optional description, and optional
  department scope. An organization-wide holiday applies to everyone; a department-scoped holiday
  applies only to employees in that department. Duplicate dates are rejected for the same scope,
  and an organization-wide date conflicts with every department scope while two different
  departments may each observe the same date. Holidays are entered manually; there is no external
  public-holiday API.
- The attendance policy stores `fullDayMinutes` (default 480), `halfDayMinutes` (default 240), and
  `allowSelfCheckInOnNonWorkingDays` (default false). Half-day must not exceed full-day. Policy and
  threshold changes affect future calculations; historical records are not rewritten.
- Corrections retain the original values as a JSON snapshot and a proposed snapshot. A request
  requires a reason, may only target an existing record in the same organization, may only be
  created by an `attendance.manage` actor or the employee who owns the record, and may only have
  one pending request per attendance record. Proposed times must fall on the record's
  organization-local date, and a proposed checkout requires a proposed check-in before it.
- Only an actor with `attendance.manage` can approve or reject, the reviewer cannot be the
  requester, and only a `PENDING` correction can transition. Approval recomputes status, worked,
  break, and late minutes through the same centralized rules engine using the schedule effective
  on the attendance date; rejection leaves the original record unchanged. Reviewer identity,
  decision timestamps, review note, and both snapshots are retained. Every decision and the
  resulting record update are written in one transaction with the audit event.

### Leave management rules

- Leave types belong to one organization and have a unique code per tenant plus `isPaid`,
  `allowHalfDay`, `requiresApproval`, and `applicableEmploymentTypes`. Deactivating a type is
  blocked while current/future policy assignments or pending requests reference it.
- A leave policy belongs to one leave type and defines the leave-year start month (1–12),
  annual entitlement, manual or annual grant method metadata, carry-forward enablement and cap,
  maximum consecutive days, negative-balance permission, cancellation-approval requirement, and
  inclusive effective dates. Policies are deactivated rather than deleted and cannot be
  deactivated while active assignments or pending requests reference them.
- Policy assignments connect one employee to one policy and denormalize `leaveTypeId`. They are
  effective-dated with inclusive dates, must fit inside both the policy effective window and the
  employee's employment window, may not overlap another assignment for the same employee and leave
  type, and are protected by a partial unique index for open-ended assignments. Ending an
  assignment sets an inclusive end date once.
- Calculation is date-only in the organization time zone. A request resolves the policy assignment
  covering every date, the effective work schedule for each date, organization and department
  holidays, and schedule weekly offs. Holidays and weekly offs are excluded from consumption; an
  uncovered non-holiday date, a request crossing a leave-year boundary, an invalid date range, a
  pre-joining date, a post-termination date, a half-day on a non-working date or for a disallowed
  type, a duplicate active request, an overlap with another active request, a consecutive-day
  limit breach, an inactive/unassigned type, or a type not applicable to the employment type is
  rejected with a stable conflict code.
- A request calculation is snapshotted as JSON and recalculated from scratch on submission. The
  snapshot records total days, working dates, excluded dates, leave type, policy summary, and the
  schedule identifiers used. Requests are `DRAFT`, `PENDING`, `APPROVED`, `REJECTED`, or
  `CANCELLED`; only explicit transitions are allowed. Drafts are created with `submitNow: false`
  and auto-approve on submit when the leave type has `requiresApproval: false`.
- Balances are a derived projection recomputed from the append-only
  `leave_balance_transactions` ledger plus pending requests. Ledger quantities are signed days:
  credits are positive, `LEAVE_USED` is negative, and `LEAVE_REVERSAL` is a positive compensating
  entry. There is no automatic accrual scheduler; opening balances, grants, adjustments, and
  carry-forwards are manual ledger entries. Opening balances are positive and unique per
  employee/type/leave year; carry-forward requires policy enablement and respects the cap;
  adjustments are signed and non-zero; adjustments that would make the available balance negative
  are rejected unless the policy allows negative balances. Corrections never edit existing ledger
  rows. `availableBalance` is the ledger net, `pendingBalance` sums pending requests, and
  `remainingBalance = availableBalance - pendingBalance`.
- Submission, approval, rejection, cancellation, and balance adjustments run under an
  organization-scoped transaction advisory lock. Approval re-checks sufficiency unless the policy
  allows negative balances or the leave type is unpaid, rejects self-approval when the reviewer is
  linked to the requesting employee, and writes the leave ledger usage entry and audit event in
  the same transaction. Approval creates `ON_LEAVE` attendance rows only where no record exists
  for that working date, using the `ADMIN` source and the leave request reference; existing
  check-ins, check-outs, and corrected records are never overwritten and are returned as
  attendance conflicts.
- Cancelling a `DRAFT` or `PENDING` request is direct. Cancelling an `APPROVED` request creates a
  pending cancellation when the snapshotted policy requires cancellation approval; otherwise it
  cancels directly. Approving a cancellation (or direct approved cancellation) adds a
  compensating `LEAVE_REVERSAL` ledger entry and removes only untouched auto-created `ON_LEAVE`
  rows tied to that request. Rows with check-in/check-out, corrections, or another source are
  preserved. Rejecting a cancellation request leaves the approved leave in place; cancellation
  reviewers cannot be the employee on the request.
- Self-service routes resolve the linked employee from the authenticated user, reject another
  employee identifier, and require `leave.self_view` / `leave.self_request`. Management routes use
  the granular leave permissions (with `leave.view`/`leave.manage` compatibility where documented)
  and tenant-scoped resource lookups. Reports require `leave.reports.view` or `leave.manage`.
- Every leave mutation writes its audit event in the same transaction as the change. Audit
  metadata carries identifiers, dates, day quantities, statuses, and field names only—never
  secrets, session tokens, or credential material.

### Payroll management rules

- **Policy.** Each organization has one `PayrollPolicy` row, created lazily with defaults: `INR`,
  precision `2`, rounding `HALF_UP`, frequency `MONTHLY`, pay basis `CALENDAR_DAYS`,
  fixed-month days `30`, absence deductions on, late deductions off (grace `10` minutes), and
  unpaid-leave deductions on. `PATCH /payroll/policy` requires at least one field and validates
  ranges (currency is a three-letter code; precision 0–4; fixed-month days 1–31; grace 0–600;
  late threshold 1–31). Policy changes affect future calculations and never rewrite finalized
  payroll. `lateOccurrencesPerDay` is the number of qualifying late occurrences that make up one
  half-day pay deduction block (the field name is legacy; see the late rule below).
- **Salary structures.** Structures are tenant-scoped with unique `name` and `code`, inclusive
  effective dates, an active flag, and ordered components. Components are `EARNING` or
  `DEDUCTION`, calculated as `FIXED` amounts or `PERCENTAGE` rates; exactly one active basic
  earning component must be `FIXED`, percentage earnings may only use the `BASIC` base, and
  percentage deductions may use `BASIC` or `GROSS_EARNINGS`. Each component carries
  applicability to employment types, a sequence, an active flag, and a proration flag. Component
  edits replace the component set and are blocked once any compensation references the structure
  (`409 SALARY_STRUCTURE_IN_USE`); descriptive metadata may still be edited. Deactivation is
  blocked while active compensation assignments reference the structure. Historical rows are
  preserved and never cascade-deleted.
- **Employee compensation.** Compensation records connect an employee to a salary structure with a
  positive `monthlySalary` (up to 4 decimals) and effective dates. Creation requires an active,
  non-terminated employee, dates inside the employment window, and an active structure effective
  across the assignment range. A new revision automatically closes the previous open revision to
  the day before the new `effectiveFrom`, increments `revisionNumber`, and rejects overlaps or
  back-dated insertions (`409 EMPLOYEE_COMPENSATION_OVERLAP`). Ending an assignment once is
  explicit and validated against its start and any later revision. Terminated employees are
  excluded from assignment options. Compensation endpoints require
  `employee_compensation.view`/`manage` or `payroll.manage`; audit events record identifiers and
  dates only, never salary amounts.
- **Periods and runs.** Periods carry a unique name, inclusive `startDate`/`endDate`, `payDate`
  on or after the start date, and a frequency defaulting to the policy. Exact duplicate dates reject
  with `PAYROLL_PERIOD_DUPLICATE`, overlapping ranges with `PAYROLL_PERIOD_OVERLAP`, and duplicate
  names with `PAYROLL_PERIOD_DUPLICATE`. A period may have at most one non-cancelled run; a new run
  is allowed only after cancellation and receives the next `runNumber`. Runs snapshot the policy's
  currency, precision, rounding mode, frequency, and pay basis at creation. Organization-scoped
  transaction advisory locks and partial unique indexes serialize concurrent period/run creation,
  processing, approval, adjustments, and payment updates.
- **Run lifecycle.** `DRAFT` → (`process` or `recalculate`) → `PROCESSING` → `review` → `REVIEWED`
  → `approve` → `APPROVED` → all payments `PAID` → `PAID`. `recalculate` is an alias for
  re-running `process` on a `DRAFT`/`PROCESSING` run and increments `calculationVersion`.
  Rejecting a `PROCESSING` or `REVIEWED` run with a mandatory reason returns it to `DRAFT`,
  stores the rejection reason/reviewer, and clears calculated employees and totals. Cancelling a
  `DRAFT`, `PROCESSING`, or `REVIEWED` run with a mandatory reason sets `CANCELLED` and records
  the canceller/reason; approved or paid runs cannot be cancelled (`409 PAYROLL_RUN_INVALID_STATE`).
  Exclusions (with a reason) and removals are editable only before processing.
- **Preview and processing validation.** Preview calculates every non-excluded employee from
  current compensation, structure, attendance, and approved leave, returning per-employee
  calculations plus blocking `errors` and non-blocking `warnings`. Processing fails with a stable
  conflict if the preview has blocking errors (for example missing coverage, invalid structure,
  inactive structure, overlap, or non-effective structure). Employees with no compensation may be
  explicitly excluded from the run.
- **Review, approval, and self-approval.** `review` requires `payroll.review` and only accepts a
  `PROCESSING` run; `approve` requires `payroll.approve` and only accepts a `REVIEWED` run that
  has calculated employees. Non-owner actors cannot approve a run they reviewed or a run containing
  their linked employee (`409 PAYROLL_SELF_APPROVAL`); the Owner role is exempt from this guard.
  Approval creates immutable payslips and snapshots in the same transaction.
- **Payments and adjustments.** Payment updates require `payroll.pay` and apply only to `APPROVED`
  runs. `PAID` requires a payment date and reference; `FAILED` requires a date or notes; duplicate
  employee entries in one request and unknown employees return `409 PAYROLL_PAYMENT_INVALID`;
  a `PAID` entry cannot revert to another status. When every employee is `PAID` the run becomes
  `PAID` and no further payment updates are allowed. No banking or payment gateway is integrated;
  payment metadata is manual tracking only. `payroll.manage` actors may add positive `EARNING` or
  `DEDUCTION` adjustments to employees on `APPROVED`/`PAID` runs (`adjustedNetPay = netPay +
adjustmentsNet`); deduction adjustments and reversal offsets cannot take adjusted net below
  zero. Reversing an adjustment creates an opposing `ACTIVE` entry and marks the original
  `REVERSED`; a reversal cannot itself be reversed and an already-reversed adjustment cannot be
  reversed again. Adjustments never alter the stored calculation snapshot; payslips show original
  gross/deductions/net alongside the adjustment total and adjusted net.
- **Calculation engine.** All money is computed with BigInt values scaled by `10^8`; no binary
  floating-point arithmetic is used for intermediate money math. Configured fixed/percentage
  components are evaluated in sequence per applicable segment. Percentages are computed against
  exact basic salary or exact segment gross earnings, then each component line is summed across
  segments and rounded once to the policy currency precision using the configured rounding mode
  (`HALF_UP`, `HALF_EVEN`, `FLOOR`, `CEIL`). Totals are derived from rounded component lines.
  Gross minus total deductions yields net, floored at zero with a warning if deductions exceed
  gross.
- **Proration.** The employed window is the intersection of the period and the employee's
  joining/employment-end dates. Under `CALENDAR_DAYS` the denominator is the number of calendar
  days in the period; under `FIXED_30_DAYS` it is `fixedMonthDays` (a full-period employee uses the
  full `fixedMonthDays` denominator while partial periods are capped at the fixed days). Each
  compensation segment's base units are prorated by its days in the employed window. A joiner or
  leaver receives only the employed portion; a mid-period revision splits the period into
  effective-dated segments, each with its own salary and structure. Compensation must cover every
  employed date without gaps or overlaps.
- **Attendance, leave, and deduction de-duplication.** Approved leave working dates within the
  employed window are marked as leave dates; unpaid leave deducts one day (or half a day for a
  half-day request) when unpaid-leave deduction is enabled. Attendance `ABSENT` deducts one day
  and `HALF_DAY` deducts half a day when absence deductions are enabled. Deductions are keyed per
  date and the largest single deduction wins, so a date is never deducted twice across unpaid
  leave, absence, and half-day attendance. Paid leave is recognized for attendance context but
  carries no pay deduction. `ON_LEAVE` attendance rows themselves do not deduct pay; unpaid leave
  is the source of the deduction.
- **Late attendance policy.** When enabled, a `LATE` record qualifies when `lateMinutes >
lateGraceMinutes` and the date is not a leave date or an already-deducted date. Qualifying
  occurrences are counted once per attendance date; every full threshold of
  `lateOccurrencesPerDay` qualifying occurrences produces one half-day deduction block
  (`floor(count / threshold) × half day`), allocated across compensation segments in proportion
  to their base units. Unused remainder occurrences produce a warning instead of a deduction.
- **Proration of fixed deductions and earnings.** Basic salary, percentage components, and any
  fixed component flagged `prorationEligible` scale with the payable ratio of the segment; fixed
  components not flagged remain full amounts. Percentage lines are marked prorated and computed
  from the prorated base. Per-date unpaid units reduce the payable segment amount before
  components are computed; late blocks are spread across segments and capped so payable units
  never go negative.
- **Historical integrity and snapshots.** Processing stores each employee's calculation snapshot
  (inputs, segments, attendance/leave summary, policy values, component lines, totals, warnings)
  and approval freezes a payslip snapshot with the calculation, employee reference, period
  summary, and run number. Later salary revisions, structure edits, policy changes, attendance
  changes, or leave approvals never modify an approved/paid run or issued payslip. Corrections to
  finalized payroll require explicit adjustment/reversal entries with audit trail.
- **Payslips and privacy.** Payslips are issued on approval with numbers
  `PS-<periodStart YYYYMMDD>-R<runNumber>-<employeeNumber>` and retain snapshot employee/period
  details plus live payment status and adjustments. Admin payslip routes require a payroll
  view/manage/process/review/approve/pay permission; `/payroll/me/payslips*` requires
  `payroll.self_view` and resolves the caller's linked employee. Self-service attempts to read
  another employee's payslip or filter by another employee return
  `403 PAYSLIP_SELF_ACCESS_DENIED`; an unlinked caller receives `403 PAYSLIP_SELF_NOT_LINKED`;
  cross-tenant identifiers return `404 PAYSLIP_NOT_FOUND`. Both PDF (`application/pdf` attachment)
  and print-friendly HTML endpoints render only authorized payslip data.
- **Reports.** Report endpoints require `payroll.reports.view` or `payroll.manage` and include
  only `APPROVED` and `PAID` runs. They support `periodId`, inclusive `from`/`to` filters
  (`from <= to`), and up to 50 explicit `runIds`. Summary, employee, department, component,
  payment-status, and period-comparison views return deterministic sorted rows and BigInt-scaled
  totals; payment views always list `PENDING`, `FAILED`, and `PAID` buckets and include
  adjustments in `adjustedNetPay` while gross/deduction/net report figures reflect the stored
  calculation snapshot. Comparison deltas are computed between consecutive included runs.
- **Statutory caveat.** Payroll is a configurable calculation and workflow engine, not a
  statutory compliance product. The built-in component examples (basic salary, HRA, special or
  conveyance allowance, provident fund, professional tax, income tax/TDS, other earnings or
  deductions) are user-defined earnings and deduction labels only. No statutory rates,
  contribution ceilings, wage ceilings, tax slabs, exemptions, rebates, surcharges, rounding
  rules, filing formats, challans, or jurisdiction-specific validation are implemented or
  implied. Organizations are responsible for configuring components and verifying all payroll,
  tax, and labour-law compliance with qualified advisors.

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
- `EMPLOYEE_CREATED`
- `EMPLOYEE_UPDATED`
- `EMPLOYEE_TERMINATED`
- `EMPLOYEE_RESTORED`
- `DEPARTMENT_CREATED`
- `DEPARTMENT_UPDATED`
- `DEPARTMENT_STATUS_CHANGED`
- `JOB_TITLE_CREATED`
- `JOB_TITLE_UPDATED`
- `JOB_TITLE_STATUS_CHANGED`
- `ATTENDANCE_RECORDED`
- `ATTENDANCE_CHECKED_IN`
- `ATTENDANCE_CHECKED_OUT`
- `ATTENDANCE_CORRECTION_REQUESTED`
- `ATTENDANCE_CORRECTION_APPROVED`
- `ATTENDANCE_CORRECTION_REJECTED`
- `ATTENDANCE_POLICY_UPDATED`
- `WORK_SCHEDULE_CREATED`
- `WORK_SCHEDULE_UPDATED`
- `WORK_SCHEDULE_STATUS_CHANGED`
- `SCHEDULE_ASSIGNED`
- `SCHEDULE_ASSIGNMENT_ENDED`
- `HOLIDAY_CREATED`
- `HOLIDAY_UPDATED`
- `LEAVE_TYPE_CREATED`
- `LEAVE_TYPE_UPDATED`
- `LEAVE_TYPE_STATUS_CHANGED`
- `LEAVE_POLICY_CREATED`
- `LEAVE_POLICY_UPDATED`
- `LEAVE_POLICY_STATUS_CHANGED`
- `LEAVE_POLICY_ASSIGNED`
- `LEAVE_POLICY_ASSIGNMENT_ENDED`
- `LEAVE_BALANCE_ADJUSTED`
- `LEAVE_REQUEST_CREATED`
- `LEAVE_REQUEST_SUBMITTED`
- `LEAVE_REQUEST_APPROVED`
- `LEAVE_REQUEST_REJECTED`
- `LEAVE_REQUEST_CANCELLED`
- `LEAVE_CANCELLATION_REQUESTED`
- `LEAVE_CANCELLATION_APPROVED`
- `LEAVE_CANCELLATION_REJECTED`
- `PAYROLL_POLICY_UPDATED`
- `SALARY_STRUCTURE_CREATED`
- `SALARY_STRUCTURE_UPDATED`
- `SALARY_STRUCTURE_STATUS_CHANGED`
- `EMPLOYEE_COMPENSATION_ASSIGNED`
- `EMPLOYEE_COMPENSATION_ENDED`
- `PAYROLL_PERIOD_CREATED`
- `PAYROLL_RUN_CREATED`
- `PAYROLL_RUN_PROCESSED`
- `PAYROLL_RUN_RECALCULATED`
- `PAYROLL_RUN_REVIEWED`
- `PAYROLL_RUN_REJECTED`
- `PAYROLL_RUN_APPROVED`
- `PAYROLL_RUN_CANCELLED`
- `PAYROLL_EMPLOYEE_EXCLUDED`
- `PAYROLL_EMPLOYEE_INCLUDED`
- `PAYROLL_PAYMENT_UPDATED`
- `PAYROLL_ADJUSTMENT_CREATED`
- `PAYROLL_ADJUSTMENT_REVERSED`

Payroll audit metadata contains only identifiers, dates, counts, statuses, reasons/notes where
applicable, and change field names—never salaries, component amounts, deductions, net pay,
payment references, or other compensation values.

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

### Employee management

All routes are scoped to the active organization derived from the session. Identifiers from
another tenant resolve to `404 NOT_FOUND`.

| Method  | Path                                                 | Permission           | Purpose                                        |
| ------- | ---------------------------------------------------- | -------------------- | ---------------------------------------------- |
| `GET`   | `/api/organizations/current/employees`               | `employees.view`     | Search, filter, sort, and paginate             |
| `POST`  | `/api/organizations/current/employees`               | `employees.create`   | Create an employee (number assigned)           |
| `GET`   | `/api/organizations/current/employees/:id`           | `employees.view`     | Employee profile                               |
| `PATCH` | `/api/organizations/current/employees/:id`           | `employees.update`   | Update an active/on-leave employee             |
| `POST`  | `/api/organizations/current/employees/:id/terminate` | `employees.delete`   | Soft-terminate with an end date                |
| `POST`  | `/api/organizations/current/employees/:id/restore`   | `employees.update`   | Restore a terminated employee                  |
| `GET`   | `/api/organizations/current/departments`             | `employees.view`     | List departments with counts and head          |
| `POST`  | `/api/organizations/current/departments`             | `departments.manage` | Create a department                            |
| `GET`   | `/api/organizations/current/departments/:id`         | `employees.view`     | Department detail                              |
| `PATCH` | `/api/organizations/current/departments/:id`         | `departments.manage` | Update name, code, description, or head        |
| `POST`  | `/api/organizations/current/departments/:id/status`  | `departments.manage` | Activate or deactivate                         |
| `GET`   | `/api/organizations/current/job-titles`              | `employees.view`     | List job titles with counts                    |
| `POST`  | `/api/organizations/current/job-titles`              | `job_titles.manage`  | Create a job title                             |
| `GET`   | `/api/organizations/current/job-titles/:id`          | `employees.view`     | Job-title detail                               |
| `PATCH` | `/api/organizations/current/job-titles/:id`          | `job_titles.manage`  | Update title, code, description, or department |
| `POST`  | `/api/organizations/current/job-titles/:id/status`   | `job_titles.manage`  | Activate or deactivate                         |

Directory query parameters: `search`, `departmentId`, `jobTitleId`, `employmentType`, `status`,
`sortBy` (`name`, `employeeNumber`, `joiningDate`, `status`, `updatedAt`), `sortDirection`
(`asc`, `desc`), `page`, and `pageSize` (1–100). Search is tenant-scoped and matches names, work
email, employee number, department name/code, and job-title title/code. The response contains the
page of employees plus `{ page, pageSize, total, totalPages }`.

Create accepts:

```json
{
  "firstName": "Ada",
  "lastName": "Lovelace",
  "workEmail": "ada@northwind.example",
  "phone": "+44 20 0000 0000",
  "profileImageUrl": "https://example.com/ada.jpg",
  "departmentId": "…",
  "jobTitleId": "…",
  "managerId": null,
  "employmentType": "FULL_TIME",
  "joiningDate": "2026-02-01",
  "employmentEndDate": null,
  "workLocation": "London",
  "userId": null
}
```

Update accepts any subset of the create fields plus `status` (`ACTIVE` or `ON_LEAVE`).
Terminated records reject updates. Termination accepts an optional `employmentEndDate`; restore
takes an empty body.

Department create/update accepts `name`, `code`, optional `description`, and optional
`headEmployeeId`. Job-title create/update accepts `title`, `code`, optional `description`, and
optional `departmentId` (use `null` for an organization-wide title). Status routes accept
`{ "isActive": true | false }`. Codes are normalized to upper case and must be unique within the
organization.

Common Phase 4 failures:

- `409 WORK_EMAIL_IN_USE` — duplicate work email in the organization.
- `409 EMPLOYEE_SELF_MANAGER`, `409 EMPLOYEE_MANAGER_CYCLE`, `409 EMPLOYEE_MANAGER_INACTIVE` —
  invalid reporting line.
- `409 EMPLOYEE_DEPARTMENT_INACTIVE`, `409 EMPLOYEE_JOB_TITLE_INACTIVE`, `409
DEPARTMENT_INACTIVE`, `409 JOB_TITLE_INACTIVE` — inactive structure referenced by a write.
- `409 EMPLOYEE_TERMINATED`, `409 EMPLOYEE_TERMINATED_READ_ONLY`, `409 EMPLOYEE_NOT_TERMINATED`
  — invalid lifecycle transition.
- `409 DEPARTMENT_IN_USE`, `409 JOB_TITLE_IN_USE` — deactivation blocked by active employees.
- `409 DEPARTMENT_CODE_IN_USE`, `409 JOB_TITLE_CODE_IN_USE` — duplicate structural code.
- `409 EMPLOYEE_USER_INVALID` — login missing an active membership or already linked.
- `422 VALIDATION_ERROR` — invalid dates, pagination, sort key, enum value, or payload shape.

### Attendance management

All attendance routes are mounted under `/api/organizations/current/attendance` and are scoped
to the active organization derived from the session. A schedule, holiday, record, correction, or
employee identifier from another tenant returns `404 NOT_FOUND`. `attendance.view` and
`attendance.manage` route guards accept either management permission where noted; self-service
routes require `attendance.self_view` or `attendance.self_check_in`. The self endpoints never
accept an employee identifier; the server resolves the linked employee from the authenticated
user.

| Method  | Path                                                   | Permission                               | Purpose                                                               |
| ------- | ------------------------------------------------------ | ---------------------------------------- | --------------------------------------------------------------------- |
| `GET`   | `/me/today`                                            | `attendance.self_view` / `self_check_in` | Today's date, schedule, holiday, weekly-off, and check-in eligibility |
| `POST`  | `/me/check-in`                                         | `attendance.self_check_in`               | Start a self-service record                                           |
| `POST`  | `/me/check-out`                                        | `attendance.self_check_in`               | Complete the open self-service record                                 |
| `GET`   | `/me/records`                                          | `attendance.self_view` / `self_check_in` | Own attendance history                                                |
| `GET`   | `/me/corrections`                                      | `attendance.self_view` / `self_check_in` | Own correction requests                                               |
| `GET`   | `/records`                                             | `attendance.view`                        | Filter, search, sort, and paginate records                            |
| `POST`  | `/records`                                             | `attendance.manage`                      | Create an admin record                                                |
| `GET`   | `/records/:recordId`                                   | `attendance.view` / `manage`             | Record detail                                                         |
| `POST`  | `/records/:recordId/corrections`                       | `attendance.self_view` / `manage`        | Request a correction                                                  |
| `GET`   | `/summary`                                             | `attendance.view`                        | Status counts and minute totals                                       |
| `GET`   | `/daily`                                               | `attendance.view`                        | Daily table for one organization-local date                           |
| `GET`   | `/missing-checkouts`                                   | `attendance.view`                        | Open records as of a date                                             |
| `GET`   | `/employees`                                           | `attendance.view` / `manage`             | Employee directory for assignments                                    |
| `GET`   | `/employees/:employeeId`                               | `attendance.view` / `manage`             | Employee attendance profile and assignments                           |
| `GET`   | `/schedules`                                           | `attendance.view` / `manage`             | Schedule directory with assignment counts                             |
| `POST`  | `/schedules`                                           | `attendance.manage`                      | Create a schedule                                                     |
| `GET`   | `/schedules/:scheduleId`                               | `attendance.view` / `manage`             | Schedule detail with assignment history                               |
| `PATCH` | `/schedules/:scheduleId`                               | `attendance.manage`                      | Update schedule fields                                                |
| `POST`  | `/schedules/:scheduleId/status`                        | `attendance.manage`                      | Activate or deactivate                                                |
| `GET`   | `/schedules/:scheduleId/assignments`                   | `attendance.view` / `manage`             | Assignment history                                                    |
| `POST`  | `/schedules/:scheduleId/assignments`                   | `attendance.manage`                      | Assign an employee effective from a date                              |
| `POST`  | `/schedules/:scheduleId/assignments/:assignmentId/end` | `attendance.manage`                      | Set an inclusive end date                                             |
| `GET`   | `/holidays`                                            | `attendance.view` / `manage`             | List holidays in a date range                                         |
| `POST`  | `/holidays`                                            | `attendance.manage`                      | Create an organization or department holiday                          |
| `GET`   | `/holidays/:holidayId`                                 | `attendance.view` / `manage`             | Holiday detail                                                        |
| `PATCH` | `/holidays/:holidayId`                                 | `attendance.manage`                      | Update holiday fields                                                 |
| `GET`   | `/policy`                                              | `attendance.view` / `manage`             | Read the organization attendance policy                               |
| `PATCH` | `/policy`                                              | `attendance.manage`                      | Update thresholds and self-service policy                             |
| `GET`   | `/corrections`                                         | `attendance.manage`                      | Correction inbox                                                      |
| `GET`   | `/corrections/:correctionId`                           | `attendance.view` / `manage`             | Correction detail (self requesters may read their own)                |
| `POST`  | `/corrections/:correctionId/approve`                   | `attendance.manage`                      | Approve and apply the proposed values                                 |
| `POST`  | `/corrections/:correctionId/reject`                    | `attendance.manage`                      | Reject and retain the original record                                 |

Record listing accepts `from`, `to`, `employeeId`, `departmentId`, `status`, `search`, `sortBy`
(`attendanceDate`, `checkInAt`, `employeeName`, `status`), `sortDirection`, `page`, and
`pageSize` (1–100). `daily` requires `date` and accepts `departmentId`, `status`, `search`,
`page`, and `pageSize`. `summary` requires `from` and `to`. `missing-checkouts` accepts `asOf`,
`employeeId`, and `departmentId`. Holiday listing accepts `from`, `to`, and `departmentId`.
Correction listing accepts `status` and `employeeId`. All list responses include
`{ page, pageSize, total, totalPages }`.

Admin record creation accepts:

```json
{
  "employeeId": "…",
  "attendanceDate": "2026-05-04",
  "checkInAt": "2026-05-04T03:30:00.000Z",
  "checkOutAt": "2026-05-04T12:30:00.000Z",
  "source": "ADMIN",
  "status": "PRESENT",
  "notes": "Regularized by HR"
}
```

`status` is optional; when omitted the rules engine derives it from the day kind and times. Admin
records may represent non-working days (`HOLIDAY`, `WEEKLY_OFF`, `ON_LEAVE`, `ABSENT`) and must not
duplicate an existing employee/date record.

Schedule create/update accepts:

```json
{
  "name": "Standard day shift",
  "description": "Monday to Friday, London hours",
  "timezone": "Europe/London",
  "workingDays": [1, 2, 3, 4, 5],
  "startTime": "09:00",
  "endTime": "18:00",
  "breakMinutes": 60,
  "graceMinutes": 10
}
```

Working days use ISO weekday numbers (`1` = Monday, `7` = Sunday). Schedule status accepts
`{ "isActive": true | false }`. Assignment create accepts
`{ "employeeId": "…", "effectiveFrom": "2026-05-01", "effectiveTo": null }`; ending accepts
`{ "effectiveTo": "2026-06-30" }`.

Holiday create/update accepts `{ "name": "Founders' Day", "date": "2026-06-01",
"departmentId": null, "description": "Optional context" }`. Policy updates accept any subset of
`fullDayMinutes`, `halfDayMinutes`, and `allowSelfCheckInOnNonWorkingDays`.

Correction requests accept the proposed snapshot and a required reason:

```json
{
  "checkInAt": "2026-05-04T03:30:00.000Z",
  "checkOutAt": "2026-05-04T13:00:00.000Z",
  "status": "PRESENT",
  "notes": null,
  "reason": "The employee forgot to check out at the end of the shift."
}
```

Review decisions accept an optional `{ "reviewNote": "Verified with the team lead." }`.

Common Phase 5 failures:

- `409 ATTENDANCE_ALREADY_RECORDED`, `409 ATTENDANCE_DUPLICATE_CHECK_IN` — a record or check-in
  already exists for the employee/date.
- `409 ATTENDANCE_ALREADY_CHECKED_OUT`, `409 ATTENDANCE_NOT_CHECKED_IN`,
  `409 ATTENDANCE_INVALID_TIME_RANGE` — invalid check-out transition.
- `409 ATTENDANCE_DATE_MISMATCH` — proposed times do not fall on the record's local date.
- `409 ATTENDANCE_EMPLOYEE_TERMINATED`, `409 ATTENDANCE_BEFORE_JOINING_DATE`,
  `409 ATTENDANCE_AFTER_EMPLOYMENT_END` — employee lifecycle boundary.
- `409 ATTENDANCE_NO_SCHEDULE`, `409 ATTENDANCE_NON_WORKING_DAY` — schedule or day eligibility.
- `409 ATTENDANCE_SELF_NOT_LINKED`, `403 ATTENDANCE_SELF_ACCESS_DENIED` — self-service access.
- `409 ATTENDANCE_OPEN_RECORD` — an open session blocks the requested change.
- `409 ATTENDANCE_CORRECTION_PENDING_EXISTS`, `409 ATTENDANCE_CORRECTION_NOT_PENDING`,
  `409 ATTENDANCE_CORRECTION_UNCHANGED` — correction state conflicts.
- `409 ATTENDANCE_SELF_APPROVAL` — the requester attempted to review their own correction.
- `409 SCHEDULE_NAME_IN_USE`, `409 SCHEDULE_IN_USE`, `409 SCHEDULE_INACTIVE` — schedule conflict.
- `409 SCHEDULE_ASSIGNMENT_OVERLAP`, `409 SCHEDULE_ASSIGNMENT_INVALID_DATE_RANGE`,
  `409 SCHEDULE_ASSIGNMENT_OUTSIDE_EMPLOYMENT`, `409 SCHEDULE_ASSIGNMENT_ALREADY_ENDED` —
  assignment conflict.
- `409 HOLIDAY_DATE_IN_USE` — duplicate holiday for the same date and scope.
- `422 VALIDATION_ERROR` — invalid date, time zone, working day, threshold, enum, or pagination.

### Leave management

All leave routes are mounted under `/api/organizations/current/leave` and are scoped to the
active organization derived from the session. Cross-tenant leave type, policy, assignment,
employee, balance, or request identifiers return `404 NOT_FOUND`. Self-service routes resolve the
linked employee from the authenticated user; management create/preview routes accept an optional
`employeeId` (and otherwise resolve the actor's linked employee). All leave mutations take a
transaction-scoped organization advisory lock where concurrency matters (submission, review,
cancellation, and ledger adjustments) and write audit events in the same transaction.

| Method  | Path                                        | Permission                                                                            | Purpose                                                      |
| ------- | ------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `GET`   | `/me/balances`                              | `leave.self_view` / `leave.self_request`                                              | Own balances, assignments, and selected leave year           |
| `GET`   | `/me/transactions`                          | `leave.self_view` / `leave.self_request`                                              | Own paginated leave ledger                                   |
| `GET`   | `/me/requests`                              | `leave.self_view` / `leave.self_request`                                              | Own paginated leave requests                                 |
| `POST`  | `/me/requests/preview`                      | `leave.self_request`                                                                  | Calculate days and projected balance without saving          |
| `POST`  | `/me/requests`                              | `leave.self_request`                                                                  | Create a draft or submit an own request                      |
| `GET`   | `/me/requests/:requestId`                   | `leave.self_view` / `leave.self_request`                                              | Own request detail with calculation and conflicts            |
| `POST`  | `/me/requests/:requestId/submit`            | `leave.self_request`                                                                  | Submit an own draft after recalculation                      |
| `POST`  | `/me/requests/:requestId/cancel`            | `leave.self_request`                                                                  | Cancel an own request or request approved-leave cancellation |
| `GET`   | `/employees`                                | leave management view/report/create/adjust permissions                                | Tenant employee selector                                     |
| `GET`   | `/types`                                    | leave view/manage/self/request permissions (not reports-only)                         | List leave types                                             |
| `POST`  | `/types`                                    | `leave.types.manage` / `leave.manage`                                                 | Create a leave type                                          |
| `GET`   | `/types/:typeId`                            | same as `GET /types`                                                                  | Leave type detail                                            |
| `PATCH` | `/types/:typeId`                            | `leave.types.manage` / `leave.manage`                                                 | Update a leave type                                          |
| `PATCH` | `/types/:typeId/status`                     | `leave.types.manage` / `leave.manage`                                                 | Activate or deactivate                                       |
| `GET`   | `/policies`                                 | `leave.view` / `leave.manage` / `leave.policies.manage` / balance or self permissions | List leave policies                                          |
| `POST`  | `/policies`                                 | `leave.policies.manage` / `leave.manage`                                              | Create a leave policy                                        |
| `GET`   | `/policies/:policyId`                       | same as `GET /policies`                                                               | Policy detail and assignments                                |
| `PATCH` | `/policies/:policyId`                       | `leave.policies.manage` / `leave.manage`                                              | Update policy rules                                          |
| `PATCH` | `/policies/:policyId/status`                | `leave.policies.manage` / `leave.manage`                                              | Activate or deactivate                                       |
| `POST`  | `/policies/:policyId/assignments`           | `leave.policies.manage` / `leave.manage`                                              | Assign a policy to an employee                               |
| `GET`   | `/assignments`                              | same as `GET /policies`                                                               | List assignments with optional ended filter                  |
| `PATCH` | `/assignments/:assignmentId/end`            | `leave.policies.manage` / `leave.manage`                                              | End an open assignment                                       |
| `POST`  | `/balances/adjustments`                     | `leave.balances.adjust` / `leave.manage`                                              | Manual opening, grant, adjustment, or carry-forward entry    |
| `GET`   | `/balances/:employeeId`                     | `leave.balances.view` / `leave.view` / `leave.manage` / `leave.balances.adjust`       | Employee balances for a leave year                           |
| `GET`   | `/balances/:employeeId/transactions`        | same as `GET /balances/:employeeId`                                                   | Employee paginated ledger                                    |
| `GET`   | `/requests`                                 | `leave.requests.view` / `leave.view` / `leave.manage` / `leave.requests.approve`      | Filter, search, sort, and paginate requests                  |
| `POST`  | `/requests/preview`                         | `leave.requests.create` / `leave.manage`                                              | Management calculation preview                               |
| `POST`  | `/requests`                                 | `leave.requests.create` / `leave.manage`                                              | Create a management draft or submission                      |
| `GET`   | `/requests/:requestId`                      | same as `GET /requests`                                                               | Management request detail                                    |
| `POST`  | `/requests/:requestId/submit`               | `leave.requests.create` / `leave.manage`                                              | Submit a draft                                               |
| `POST`  | `/requests/:requestId/approve`              | `leave.requests.approve` / `leave.manage`                                             | Approve a pending request                                    |
| `POST`  | `/requests/:requestId/reject`               | `leave.requests.approve` / `leave.manage`                                             | Reject a pending request                                     |
| `POST`  | `/requests/:requestId/cancel`               | `leave.requests.cancel` / `leave.manage`                                              | Cancel or request cancellation                               |
| `POST`  | `/requests/:requestId/cancellation/approve` | `leave.requests.approve` / `leave.manage`                                             | Approve a pending cancellation                               |
| `POST`  | `/requests/:requestId/cancellation/reject`  | `leave.requests.approve` / `leave.manage`                                             | Reject a pending cancellation                                |
| `GET`   | `/reports/pending`                          | `leave.reports.view` / `leave.manage`                                                 | Pending queue with totals by leave type and department       |
| `GET`   | `/reports/employees`                        | `leave.reports.view` / `leave.manage`                                                 | Approved and pending days per employee                       |
| `GET`   | `/reports/departments`                      | `leave.reports.view` / `leave.manage`                                                 | Approved and pending days per department                     |
| `GET`   | `/reports/utilization`                      | `leave.reports.view` / `leave.manage`                                                 | Approved days and requests per leave type                    |

`/me/balances` and `/me/transactions` accept `leaveYear`; transaction endpoints also accept
`leaveTypeId`, `page`, and `pageSize` (1–100). `/me/requests` accepts `status`, `leaveTypeId`,
`page`, and `pageSize`. Management `/requests` accepts `status`, `employeeId`, `departmentId`,
`leaveTypeId`, `from`, `to`, `search`, `sortBy` (`submittedAt`, `startDate`, `employeeName`,
`status`), `sortDirection`, `page`, and `pageSize`; `to` before `from` is rejected. `/employees`
accepts `search`, `departmentId`, and `includeTerminated` (default false). `/assignments` accepts
`employeeId`, `leaveTypeId`, and `includeEnded`. Report endpoints other than pending require `from`
and `to` and accept optional `departmentId` and `leaveTypeId`; report days come from each request's
snapshotted working dates intersected with the range (half-days count 0.5).

Leave type create/update accepts:

```json
{
  "name": "Annual leave",
  "code": "ANNUAL",
  "description": "Planned vacation",
  "isPaid": true,
  "allowHalfDay": true,
  "requiresApproval": true,
  "applicableEmploymentTypes": ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"]
}
```

Leave policy create accepts:

```json
{
  "leaveTypeId": "…",
  "name": "Standard annual leave",
  "leaveYearStartMonth": 1,
  "annualEntitlementDays": 20,
  "grantMethod": "MANUAL",
  "carryForwardAllowed": true,
  "maxCarryForwardDays": 5,
  "maxConsecutiveDays": 15,
  "allowNegativeBalance": false,
  "requiresCancellationApproval": true,
  "effectiveFrom": "2026-01-01",
  "effectiveTo": null
}
```

Policy assignment create accepts
`{ "employeeId": "…", "effectiveFrom": "2026-01-01", "effectiveTo": null }`; ending accepts
`{ "effectiveTo": "2026-12-31" }`. Balance adjustments accept:

```json
{
  "employeeId": "…",
  "leaveTypeId": "…",
  "effectiveDate": "2026-01-01",
  "transactionType": "OPENING",
  "quantity": 20,
  "reason": "Initial annual entitlement"
}
```

`transactionType` is one of `OPENING`, `GRANT`, `ADJUSTMENT`, or `CARRY_FORWARD`; quantities are
signed multiples of 0.5 and must be non-zero. Request preview/create accepts:

```json
{
  "leaveTypeId": "…",
  "startDate": "2026-05-04",
  "endDate": "2026-05-06",
  "isHalfDay": false,
  "halfDayPeriod": null,
  "reason": "Family trip",
  "submitNow": true
}
```

Management create/preview also accept optional `employeeId`. Review decisions accept an optional
`{ "reviewNote": "Approved with handover plan." }`. Cancellation accepts a required
`{ "reason": "Plans changed." }` (minimum 5 characters).

Common Phase 6 failures:

- `409 LEAVE_TYPE_CODE_IN_USE`, `409 LEAVE_TYPE_IN_USE`, `409 LEAVE_TYPE_INACTIVE`,
  `409 LEAVE_TYPE_NOT_APPLICABLE` — leave type conflict or applicability.
- `409 LEAVE_POLICY_NAME_IN_USE`, `409 LEAVE_POLICY_IN_USE`, `409 LEAVE_POLICY_INACTIVE`,
  `409 LEAVE_POLICY_NOT_EFFECTIVE` — policy conflict or effective window.
- `409 LEAVE_POLICY_ASSIGNMENT_OVERLAP`, `409 LEAVE_POLICY_ASSIGNMENT_INVALID_DATE_RANGE`,
  `409 LEAVE_POLICY_ASSIGNMENT_OUTSIDE_EMPLOYMENT`, `409 LEAVE_POLICY_ASSIGNMENT_ALREADY_ENDED` —
  assignment conflict.
- `409 LEAVE_NO_SCHEDULE`, `409 LEAVE_DATE_RANGE_INVALID`, `409 LEAVE_DATE_RANGE_TOO_LONG`,
  `409 LEAVE_YEAR_BOUNDARY`, `409 LEAVE_HALF_DAY_NOT_ALLOWED`, `409 LEAVE_HALF_DAY_INVALID`,
  `409 LEAVE_NON_WORKING_RANGE`, `409 LEAVE_MAX_CONSECUTIVE_EXCEEDED` — calculation rules.
- `409 LEAVE_BEFORE_JOINING_DATE`, `409 LEAVE_AFTER_EMPLOYMENT_END`,
  `409 LEAVE_EMPLOYEE_TERMINATED` — employment boundary.
- `409 LEAVE_OVERLAP`, `409 LEAVE_DUPLICATE_REQUEST` — overlapping or duplicate active request.
- `409 LEAVE_INSUFFICIENT_BALANCE`, `409 LEAVE_NEGATIVE_BALANCE_BLOCKED`,
  `409 LEAVE_OPENING_BALANCE_EXISTS`, `409 LEAVE_CARRY_FORWARD_DISABLED`,
  `409 LEAVE_CARRY_FORWARD_LIMIT`, `409 LEAVE_LEDGER_INVALID` — balance and ledger conflict.
- `409 LEAVE_REQUEST_NOT_DRAFT`, `409 LEAVE_REQUEST_NOT_PENDING`,
  `409 LEAVE_REQUEST_NOT_APPROVED`, `409 LEAVE_REQUEST_NOT_CANCELLABLE`,
  `409 LEAVE_CANCELLATION_NOT_PENDING` — invalid status transition.
- `409 LEAVE_SELF_APPROVAL` — reviewer is linked to the employee on the request.
- `409 LEAVE_SELF_NOT_LINKED`, `403 LEAVE_SELF_ACCESS_DENIED` — self-service access.
- `422 VALIDATION_ERROR` — invalid date, enum, quantity, filter, pagination, or malformed UUID.

### Payroll management

All payroll routes are mounted under `/api/organizations/current/payroll` and are tenant-scoped
from the authenticated session. Cross-tenant structure, compensation, period, run, employee,
payslip, adjustment, or validation identifiers return `404 NOT_FOUND`. Every mutation runs in a
transaction (using an organization-scoped advisory lock where concurrent writes matter) and
writes its audit event in the same transaction. Payslip PDF and print endpoints return raw
`application/pdf` or `text/html` responses rather than the JSON envelope.

| Method   | Path                                             | Permission                                                                                                      | Purpose                                                     |
| -------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `GET`    | `/policy`                                        | `payroll.view` / `payroll.manage` / `payroll.process` / `payroll.reports.view` / structure or compensation view | Read organization payroll policy                            |
| `PATCH`  | `/policy`                                        | `payroll.manage`                                                                                                | Update currency, rounding, frequency, pay basis, deductions |
| `GET`    | `/salary-structures`                             | `salary_structures.manage` / `payroll.view` / `payroll.manage` / compensation view permissions                  | List salary structures with components                      |
| `POST`   | `/salary-structures`                             | `salary_structures.manage`                                                                                      | Create a salary structure                                   |
| `GET`    | `/salary-structures/:structureId`                | same as `GET /salary-structures`                                                                                | Structure detail and components                             |
| `PATCH`  | `/salary-structures/:structureId`                | `salary_structures.manage`                                                                                      | Update metadata or replace components before use            |
| `PATCH`  | `/salary-structures/:structureId/status`         | `salary_structures.manage`                                                                                      | Activate or deactivate a structure                          |
| `GET`    | `/employee-compensations`                        | `employee_compensation.view` / `employee_compensation.manage` / `payroll.manage`                                | List compensation revisions and filters                     |
| `POST`   | `/employee-compensations`                        | `employee_compensation.manage`                                                                                  | Assign or revise employee compensation                      |
| `GET`    | `/employee-compensations/options`                | same as `GET /employee-compensations`                                                                           | Active employee selector (terminated excluded)              |
| `GET`    | `/employee-compensations/:compensationId`        | same as `GET /employee-compensations`                                                                           | Compensation detail                                         |
| `PATCH`  | `/employee-compensations/:compensationId/end`    | `employee_compensation.manage`                                                                                  | End an open-ended compensation revision                     |
| `GET`    | `/periods`                                       | `payroll.view` / `manage` / `process` / `review` / `approve` / `pay`                                            | List payroll periods                                        |
| `POST`   | `/periods`                                       | `payroll.manage`                                                                                                | Create a payroll period                                     |
| `GET`    | `/periods/:periodId`                             | same as `GET /periods`                                                                                          | Period detail with run counts                               |
| `GET`    | `/runs`                                          | same as `GET /periods`                                                                                          | Paginated runs filtered by period/status                    |
| `POST`   | `/runs`                                          | `payroll.manage` / `payroll.process`                                                                            | Create a draft run for a period                             |
| `GET`    | `/runs/:runId`                                   | same as `GET /periods`                                                                                          | Run detail, employees, adjustments, and totals              |
| `GET`    | `/runs/:runId/preview`                           | `payroll.manage` / `payroll.process` / `payroll.review`                                                         | Validate and preview draft calculations                     |
| `POST`   | `/runs/:runId/process`                           | `payroll.process`                                                                                               | Calculate and validate a draft/processing run               |
| `POST`   | `/runs/:runId/recalculate`                       | `payroll.process`                                                                                               | Recalculate a draft/processing run                          |
| `POST`   | `/runs/:runId/exclusions`                        | `payroll.manage` / `payroll.process`                                                                            | Exclude an employee from a draft run with a reason          |
| `DELETE` | `/runs/:runId/exclusions/:employeeId`            | `payroll.manage` / `payroll.process`                                                                            | Remove an exclusion from a draft run                        |
| `POST`   | `/runs/:runId/review`                            | `payroll.review`                                                                                                | Mark a processed run reviewed                               |
| `POST`   | `/runs/:runId/reject`                            | `payroll.review`                                                                                                | Reject a processed/reviewed run back to draft with reason   |
| `POST`   | `/runs/:runId/approve`                           | `payroll.approve`                                                                                               | Approve and finalize a reviewed run and issue payslips      |
| `POST`   | `/runs/:runId/cancel`                            | `payroll.manage` / `payroll.process`                                                                            | Cancel an unapproved run with a reason                      |
| `PATCH`  | `/runs/:runId/payments`                          | `payroll.pay`                                                                                                   | Bulk update manual payment statuses on an approved run      |
| `POST`   | `/runs/:runId/employees/:employeeId/adjustments` | `payroll.manage`                                                                                                | Add an audited earning/deduction adjustment                 |
| `POST`   | `/runs/:runId/adjustments/:adjustmentId/reverse` | `payroll.manage`                                                                                                | Reverse an adjustment with an opposing entry                |
| `GET`    | `/payslips`                                      | `payroll.view` / `manage` / `process` / `review` / `approve` / `pay`                                            | Administrative paginated payslip directory                  |
| `GET`    | `/payslips/:payslipId`                           | same as `GET /payslips`                                                                                         | Administrative payslip detail                               |
| `GET`    | `/payslips/:payslipId/pdf`                       | same as `GET /payslips`                                                                                         | Download payslip PDF attachment                             |
| `GET`    | `/payslips/:payslipId/print`                     | same as `GET /payslips`                                                                                         | Print-friendly payslip HTML                                 |
| `GET`    | `/me/payslips`                                   | `payroll.self_view`                                                                                             | Own payslips (linked employee only)                         |
| `GET`    | `/me/payslips/:payslipId`                        | `payroll.self_view`                                                                                             | Own payslip detail                                          |
| `GET`    | `/me/payslips/:payslipId/pdf`                    | `payroll.self_view`                                                                                             | Download own payslip PDF                                    |
| `GET`    | `/me/payslips/:payslipId/print`                  | `payroll.self_view`                                                                                             | Print-friendly own payslip HTML                             |
| `GET`    | `/reports/summary`                               | `payroll.reports.view` / `payroll.manage`                                                                       | Run-level payroll summary                                   |
| `GET`    | `/reports/employees`                             | same as `/reports/summary`                                                                                      | Employee-wise payroll totals                                |
| `GET`    | `/reports/departments`                           | same as `/reports/summary`                                                                                      | Department-wise payroll totals                              |
| `GET`    | `/reports/components`                            | same as `/reports/summary`                                                                                      | Earnings and deduction component totals                     |
| `GET`    | `/reports/payments`                              | same as `/reports/summary`                                                                                      | Payment status buckets and adjusted net                     |
| `GET`    | `/reports/comparison`                            | same as `/reports/summary`                                                                                      | Period-to-period totals and deltas                          |

Query parameters: `/employee-compensations` accepts `employeeId`, `salaryStructureId`, and
`includeEnded` (default true); `/runs` accepts `periodId`, `status`, `page`, and `pageSize`
(1–100); `/payslips` and `/me/payslips` accept `employeeId` (self routes reject any other
employee), `runId`, `page`, and `pageSize`; every report accepts optional `periodId`,
`from`, `to` (inclusive period-date filters, `from <= to`), and comma-separated `runIds` (up to
50 UUIDs). `GET /me/payslips` requires a linked employee profile or returns
`403 PAYSLIP_SELF_NOT_LINKED`.

Salary structure create accepts:

```json
{
  "name": "Standard structure",
  "code": "STD",
  "description": "Default engineering structure",
  "effectiveFrom": "2026-01-01",
  "effectiveTo": null,
  "components": [
    {
      "name": "Basic salary",
      "code": "BASIC",
      "type": "EARNING",
      "calculationType": "FIXED",
      "amount": 0,
      "percentage": 0,
      "percentageBase": null,
      "isBasic": true,
      "prorationEligible": true,
      "appliesToEmploymentTypes": ["FULL_TIME"],
      "sequence": 1,
      "isActive": true,
      "notes": null
    },
    {
      "name": "House rent allowance",
      "code": "HRA",
      "type": "EARNING",
      "calculationType": "PERCENTAGE",
      "amount": 0,
      "percentage": 40,
      "percentageBase": "BASIC",
      "isBasic": false,
      "prorationEligible": true,
      "appliesToEmploymentTypes": ["FULL_TIME"],
      "sequence": 2,
      "isActive": true,
      "notes": null
    }
  ]
}
```

Compensation create accepts
`{ "employeeId": "…", "salaryStructureId": "…", "monthlySalary": 30000, "effectiveFrom": "2026-01-01", "effectiveTo": null, "changeReason": "Initial assignment" }`;
ending accepts `{ "effectiveTo": "2026-12-31" }`. Period create accepts
`{ "name": "June 2026", "startDate": "2026-06-01", "endDate": "2026-06-30", "payDate": "2026-07-01" }`
(optional `frequency`, `notes`). Run create accepts `{ "periodId": "…" }`. Exclusions accept
`{ "employeeId": "…", "reason": "Unpaid leave of absence" }`. Review and approval accept optional
`{ "note": "…" }`; reject and cancel require `{ "reason": "…" }` (minimum 3 characters).

Payment updates accept:

```json
{
  "payments": [
    {
      "employeeId": "…",
      "paymentStatus": "PAID",
      "paymentDate": "2026-07-02",
      "paymentReference": "NEFT-REF-001",
      "paymentNotes": null
    }
  ]
}
```

`paymentStatus` is `PENDING`, `PAID`, or `FAILED`. `PAID` requires `paymentDate` and
`paymentReference`; `FAILED` requires `paymentDate` or `paymentNotes`; unknown or duplicate
employee entries are rejected with `409 PAYROLL_PAYMENT_INVALID`. Adjustments accept
`{ "type": "EARNING", "amount": 500, "reason": "Retention bonus correction" }` (type is `EARNING`
or `DEDUCTION`); reversal accepts `{ "reason": "…" }`.

Common Phase 7 failures:

- `409 PAYROLL_POLICY_INVALID`, `409 SALARY_STRUCTURE_INVALID_RANGE`,
  `409 SALARY_STRUCTURE_BASIC_REQUIRED`, `409 SALARY_STRUCTURE_COMPONENT_INVALID` — policy or
  structure component/configuration validation.
- `409 SALARY_STRUCTURE_NAME_IN_USE`, `409 SALARY_STRUCTURE_CODE_IN_USE`,
  `409 SALARY_STRUCTURE_IN_USE`, `409 SALARY_STRUCTURE_INACTIVE`,
  `409 SALARY_STRUCTURE_NOT_EFFECTIVE` — structure uniqueness, effective window, or lifecycle.
- `409 EMPLOYEE_COMPENSATION_OVERLAP`, `409 EMPLOYEE_COMPENSATION_INVALID_RANGE`,
  `409 EMPLOYEE_COMPENSATION_OUTSIDE_EMPLOYMENT`, `409 EMPLOYEE_COMPENSATION_ALREADY_ENDED`,
  `409 EMPLOYEE_COMPENSATION_NOT_FOUND` — compensation assignment rules.
- `409 PAYROLL_PERIOD_DUPLICATE`, `409 PAYROLL_PERIOD_OVERLAP`, `409 PAYROLL_PERIOD_IN_USE` —
  period conflicts.
- `409 PAYROLL_RUN_DUPLICATE`, `409 PAYROLL_RUN_NOT_EDITABLE`, `409 PAYROLL_RUN_INVALID_STATE`,
  `409 PAYROLL_RUN_NOT_CALCULATED`, `409 PAYROLL_RUN_NO_EMPLOYEES` — run lifecycle conflicts.
- `409 PAYROLL_MISSING_COMPENSATION`, `409 PAYROLL_INVALID_COMPENSATION` — calculation preview or
  processing cannot cover an employee.
- `409 PAYROLL_EMPLOYEE_ALREADY_EXCLUDED`, `409 PAYROLL_EMPLOYEE_NOT_EXCLUDED`,
  `409 PAYROLL_SELF_APPROVAL`, `409 PAYROLL_REJECTION_REASON_REQUIRED` — exclusions and review.
- `409 PAYROLL_PAYMENT_INVALID`, `409 PAYROLL_ADJUSTMENT_NOT_ALLOWED`,
  `409 PAYROLL_ADJUSTMENT_ALREADY_REVERSED`, `409 PAYROLL_ADJUSTMENT_REVERSAL_INVALID` — payment
  and adjustment safeguards.
- `404 PAYSLIP_NOT_FOUND`, `403 PAYSLIP_SELF_NOT_LINKED`, `403 PAYSLIP_SELF_ACCESS_DENIED` —
  payslip and self-service access.
- `422 VALIDATION_ERROR` — malformed identifiers, dates, amounts, enums, filters, or pagination.

### Error codes

| Code                                         | Typical status | Meaning                                                    |
| -------------------------------------------- | -------------- | ---------------------------------------------------------- |
| `VALIDATION_ERROR`                           | 422            | Shared Zod validation failed                               |
| `BAD_REQUEST`                                | 400            | Malformed JSON or request                                  |
| `UNAUTHENTICATED`                            | 401            | Missing, expired, or revoked session                       |
| `FORBIDDEN`                                  | 403            | Missing permission, membership, or active organization     |
| `PERMISSION_ESCALATION`                      | 403            | Requested permissions exceed the actor's set               |
| `INVALID_CREDENTIALS`                        | 401            | Generic email/password failure                             |
| `EMAIL_IN_USE`                               | 409            | Email already belongs to an account                        |
| `ORGANIZATION_SLUG_IN_USE`                   | 409            | Organization slug already exists                           |
| `ROLE_KEY_IN_USE`                            | 409            | Role key already exists in the organization                |
| `ROLE_IN_USE`                                | 409            | Role is still assigned to memberships                      |
| `SYSTEM_ROLE_PROTECTED`                      | 409            | System role cannot be changed or deleted                   |
| `LAST_OWNER_PROTECTED`                       | 409            | Last active owner cannot be removed or demoted             |
| `WORK_EMAIL_IN_USE`                          | 409            | Work email already used in the organization                |
| `EMPLOYEE_NUMBER_CONFLICT`                   | 409            | Generated employee number collided; retry                  |
| `EMPLOYEE_SELF_MANAGER`                      | 409            | Employee cannot report to themselves                       |
| `EMPLOYEE_MANAGER_CYCLE`                     | 409            | Reporting line would contain a cycle                       |
| `EMPLOYEE_MANAGER_INACTIVE`                  | 409            | Reporting manager is terminated                            |
| `EMPLOYEE_DEPARTMENT_INACTIVE`               | 409            | Referenced department is inactive                          |
| `EMPLOYEE_JOB_TITLE_INACTIVE`                | 409            | Referenced job title is inactive                           |
| `EMPLOYEE_TERMINATED`                        | 409            | Employee is already terminated                             |
| `EMPLOYEE_TERMINATED_READ_ONLY`              | 409            | Terminated employee record cannot be edited                |
| `EMPLOYEE_NOT_TERMINATED`                    | 409            | Only terminated employees can be restored                  |
| `EMPLOYEE_DATE_RANGE_INVALID`                | 409            | Employment end date precedes the joining date              |
| `EMPLOYEE_USER_INVALID`                      | 409            | Login is not an active member or is already linked         |
| `DEPARTMENT_CODE_IN_USE`                     | 409            | Department code already exists                             |
| `DEPARTMENT_IN_USE`                          | 409            | Department still has active employees                      |
| `DEPARTMENT_INACTIVE`                        | 409            | Department is inactive                                     |
| `JOB_TITLE_CODE_IN_USE`                      | 409            | Job-title code already exists                              |
| `JOB_TITLE_IN_USE`                           | 409            | Job title still has active employees                       |
| `JOB_TITLE_INACTIVE`                         | 409            | Job title is inactive                                      |
| `ATTENDANCE_ALREADY_RECORDED`                | 409            | Attendance already exists for the employee/date            |
| `ATTENDANCE_DUPLICATE_CHECK_IN`              | 409            | An attendance record is already open or recorded           |
| `ATTENDANCE_ALREADY_CHECKED_OUT`             | 409            | The record is already checked out                          |
| `ATTENDANCE_NOT_CHECKED_IN`                  | 409            | Check-out requires an open check-in                        |
| `ATTENDANCE_OPEN_RECORD`                     | 409            | An open record blocks the requested operation              |
| `ATTENDANCE_INVALID_TIME_RANGE`              | 409            | Check-out is not after check-in                            |
| `ATTENDANCE_DATE_MISMATCH`                   | 409            | Times do not fall on the attendance date                   |
| `ATTENDANCE_EMPLOYEE_TERMINATED`             | 409            | Terminated employees cannot record attendance              |
| `ATTENDANCE_BEFORE_JOINING_DATE`             | 409            | Attendance predates the joining date                       |
| `ATTENDANCE_AFTER_EMPLOYMENT_END`            | 409            | Attendance follows the employment end date                 |
| `ATTENDANCE_NO_SCHEDULE`                     | 409            | No schedule is effective for the employee/date             |
| `ATTENDANCE_NON_WORKING_DAY`                 | 409            | Self check-in is disabled on this non-working day          |
| `ATTENDANCE_SELF_NOT_LINKED`                 | 409            | The actor has no linked employee profile                   |
| `ATTENDANCE_SELF_ACCESS_DENIED`              | 403            | The actor attempted to access another employee's record    |
| `ATTENDANCE_POLICY_INVALID`                  | 409            | Attendance policy thresholds are invalid                   |
| `ATTENDANCE_CORRECTION_PENDING_EXISTS`       | 409            | A pending correction already exists for the record         |
| `ATTENDANCE_CORRECTION_NOT_PENDING`          | 409            | Only pending corrections can be reviewed                   |
| `ATTENDANCE_CORRECTION_UNCHANGED`            | 409            | Proposed values match the current record                   |
| `ATTENDANCE_SELF_APPROVAL`                   | 409            | Reviewers cannot approve their own correction              |
| `SCHEDULE_NAME_IN_USE`                       | 409            | Schedule name already exists in the organization           |
| `SCHEDULE_IN_USE`                            | 409            | Current or future assignments block deactivation           |
| `SCHEDULE_INACTIVE`                          | 409            | Inactive schedules cannot receive assignments              |
| `SCHEDULE_ASSIGNMENT_OVERLAP`                | 409            | Assignment dates overlap an existing assignment            |
| `SCHEDULE_ASSIGNMENT_INVALID_DATE_RANGE`     | 409            | Assignment end precedes its start                          |
| `SCHEDULE_ASSIGNMENT_OUTSIDE_EMPLOYMENT`     | 409            | Assignment falls outside employment dates                  |
| `SCHEDULE_ASSIGNMENT_ALREADY_ENDED`          | 409            | Assignment already has an end date                         |
| `HOLIDAY_DATE_IN_USE`                        | 409            | Duplicate holiday for the same date and scope              |
| `LEAVE_TYPE_CODE_IN_USE`                     | 409            | Leave type code already exists in the organization         |
| `LEAVE_TYPE_IN_USE`                          | 409            | Active assignments or pending requests block deactivate    |
| `LEAVE_TYPE_INACTIVE`                        | 409            | Leave type is inactive                                     |
| `LEAVE_TYPE_NOT_APPLICABLE`                  | 409            | Employment type is not eligible for the leave type         |
| `LEAVE_POLICY_NAME_IN_USE`                   | 409            | Leave policy name already exists in the organization       |
| `LEAVE_POLICY_IN_USE`                        | 409            | Active assignments or pending requests block deactivate    |
| `LEAVE_POLICY_INACTIVE`                      | 409            | Assigned leave policy is inactive                          |
| `LEAVE_POLICY_NOT_EFFECTIVE`                 | 409            | Policy or assignment dates are outside its window          |
| `LEAVE_POLICY_ASSIGNMENT_OVERLAP`            | 409            | Assignment overlaps an existing policy assignment          |
| `LEAVE_POLICY_ASSIGNMENT_INVALID_DATE_RANGE` | 409            | Assignment end precedes its start                          |
| `LEAVE_POLICY_ASSIGNMENT_OUTSIDE_EMPLOYMENT` | 409            | Assignment falls outside employment dates                  |
| `LEAVE_POLICY_ASSIGNMENT_ALREADY_ENDED`      | 409            | Assignment already has an end date                         |
| `LEAVE_NO_SCHEDULE`                          | 409            | No work schedule covers a non-holiday date                 |
| `LEAVE_DATE_RANGE_INVALID`                   | 409            | Request date range is invalid                              |
| `LEAVE_DATE_RANGE_TOO_LONG`                  | 409            | Request range exceeds the supported calculation window     |
| `LEAVE_YEAR_BOUNDARY`                        | 409            | Request crosses a leave-year boundary                      |
| `LEAVE_HALF_DAY_NOT_ALLOWED`                 | 409            | Leave type does not allow half days                        |
| `LEAVE_HALF_DAY_INVALID`                     | 409            | Half-day request targets invalid or non-working date       |
| `LEAVE_NON_WORKING_RANGE`                    | 409            | Range contains no working days                             |
| `LEAVE_BEFORE_JOINING_DATE`                  | 409            | Request predates the joining date                          |
| `LEAVE_AFTER_EMPLOYMENT_END`                 | 409            | Request follows the employment end date                    |
| `LEAVE_EMPLOYEE_TERMINATED`                  | 409            | Terminated employee cannot receive leave                   |
| `LEAVE_OVERLAP`                              | 409            | Request overlaps another active leave request              |
| `LEAVE_DUPLICATE_REQUEST`                    | 409            | Duplicate active request for the same range/period         |
| `LEAVE_MAX_CONSECUTIVE_EXCEEDED`             | 409            | Leave exceeds the policy consecutive-day limit             |
| `LEAVE_INSUFFICIENT_BALANCE`                 | 409            | Requested days exceed available balance                    |
| `LEAVE_NEGATIVE_BALANCE_BLOCKED`             | 409            | Adjustment would make balance negative                     |
| `LEAVE_OPENING_BALANCE_EXISTS`               | 409            | Opening entry already exists for type/year                 |
| `LEAVE_CARRY_FORWARD_DISABLED`               | 409            | Policy does not allow carry forward                        |
| `LEAVE_CARRY_FORWARD_LIMIT`                  | 409            | Carry forward exceeds policy cap                           |
| `LEAVE_REQUEST_NOT_DRAFT`                    | 409            | Only drafts can be submitted                               |
| `LEAVE_REQUEST_NOT_PENDING`                  | 409            | Only pending requests can be reviewed                      |
| `LEAVE_REQUEST_NOT_APPROVED`                 | 409            | Operation requires an approved request                     |
| `LEAVE_REQUEST_NOT_CANCELLABLE`              | 409            | Request can no longer be cancelled                         |
| `LEAVE_CANCELLATION_NOT_PENDING`             | 409            | No pending cancellation request exists                     |
| `LEAVE_SELF_APPROVAL`                        | 409            | Reviewer is linked to the requesting employee              |
| `LEAVE_SELF_NOT_LINKED`                      | 409            | No linked employee profile for self-service                |
| `LEAVE_SELF_ACCESS_DENIED`                   | 403            | Actor attempted to access another employee's leave         |
| `LEAVE_LEDGER_INVALID`                       | 409            | Invalid ledger entry or duplicate reversal                 |
| `PAYROLL_POLICY_INVALID`                     | 409            | Payroll policy configuration is invalid                    |
| `SALARY_STRUCTURE_NAME_IN_USE`               | 409            | Salary structure name already exists                       |
| `SALARY_STRUCTURE_CODE_IN_USE`               | 409            | Salary structure code already exists                       |
| `SALARY_STRUCTURE_IN_USE`                    | 409            | Structure is referenced or active compensation blocks edit |
| `SALARY_STRUCTURE_INACTIVE`                  | 409            | Salary structure is inactive                               |
| `SALARY_STRUCTURE_NOT_EFFECTIVE`             | 409            | Structure effective dates do not cover assignment          |
| `SALARY_STRUCTURE_COMPONENT_INVALID`         | 409            | Salary structure components are invalid                    |
| `SALARY_STRUCTURE_INVALID_RANGE`             | 409            | Structure effective dates are invalid                      |
| `SALARY_STRUCTURE_BASIC_REQUIRED`            | 409            | Structure lacks one valid basic earning component          |
| `EMPLOYEE_COMPENSATION_OVERLAP`              | 409            | Compensation overlaps another revision                     |
| `EMPLOYEE_COMPENSATION_INVALID_RANGE`        | 409            | Compensation date range is invalid                         |
| `EMPLOYEE_COMPENSATION_OUTSIDE_EMPLOYMENT`   | 409            | Compensation falls outside employment dates                |
| `EMPLOYEE_COMPENSATION_ALREADY_ENDED`        | 409            | Compensation revision already has an end date              |
| `EMPLOYEE_COMPENSATION_NOT_FOUND`            | 404            | Compensation revision was not found                        |
| `PAYROLL_PERIOD_DUPLICATE`                   | 409            | Duplicate period name or exact date range                  |
| `PAYROLL_PERIOD_OVERLAP`                     | 409            | Payroll period overlaps an existing period                 |
| `PAYROLL_PERIOD_IN_USE`                      | 409            | Period cannot be changed while runs reference it           |
| `PAYROLL_RUN_DUPLICATE`                      | 409            | An active run already exists for the period                |
| `PAYROLL_RUN_NOT_EDITABLE`                   | 409            | Run state no longer allows exclusion edits                 |
| `PAYROLL_RUN_INVALID_STATE`                  | 409            | Requested action is invalid for the run state              |
| `PAYROLL_RUN_NOT_CALCULATED`                 | 409            | Run has no calculated employees for approval               |
| `PAYROLL_RUN_NO_EMPLOYEES`                   | 409            | Run has no eligible employees                              |
| `PAYROLL_MISSING_COMPENSATION`               | 409            | Employee compensation does not cover the period            |
| `PAYROLL_INVALID_COMPENSATION`               | 409            | Compensation or structure is invalid for calculation       |
| `PAYROLL_EMPLOYEE_ALREADY_EXCLUDED`          | 409            | Employee is already excluded from the run                  |
| `PAYROLL_EMPLOYEE_NOT_EXCLUDED`              | 409            | Employee exclusion was not found                           |
| `PAYROLL_SELF_APPROVAL`                      | 409            | Actor cannot approve a self-reviewed/own payroll run       |
| `PAYROLL_REJECTION_REASON_REQUIRED`          | 422            | Rejection requires a reason                                |
| `PAYROLL_PAYMENT_INVALID`                    | 409            | Payment update or status transition is invalid             |
| `PAYROLL_ADJUSTMENT_NOT_ALLOWED`             | 409            | Adjustment or reversal would leave invalid adjusted net    |
| `PAYROLL_ADJUSTMENT_ALREADY_REVERSED`        | 409            | Adjustment has already been reversed                       |
| `PAYROLL_ADJUSTMENT_REVERSAL_INVALID`        | 409            | Reversal entry cannot itself be reversed                   |
| `PAYSLIP_NOT_FOUND`                          | 404            | Payslip is not found in the organization                   |
| `PAYSLIP_SELF_NOT_LINKED`                    | 403            | Actor has no linked employee profile                       |
| `PAYSLIP_SELF_ACCESS_DENIED`                 | 403            | Actor attempted to access another employee's payslip       |
| `RATE_LIMITED`                               | 429            | Login rate limit exceeded                                  |
| `NOT_FOUND`                                  | 404            | Route, member, or role not found in the resolved tenant    |
| `SERVICE_NOT_READY`                          | 503            | Readiness check failed                                     |
| `INTERNAL_ERROR`                             | 500            | Safe unexpected-error response                             |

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

| Model                         | Purpose                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `Organization`                | Tenant boundary. Unique slug, IANA time zone, timestamps.                                               |
| `User`                        | Global identity with unique email, names, and Argon2id `passwordHash`.                                  |
| `Session`                     | Server-held session: unique token hash, expiry, rotation, revocation, client metadata, active tenant.   |
| `Membership`                  | Connects a `User` to an `Organization`; unique per `(organizationId, userId)`; one optional role.       |
| `Role`                        | Organization-scoped role definition; unique per `(organizationId, key)`; system or custom.              |
| `Permission`                  | Global permission definition keyed by the catalog key.                                                  |
| `RolePermission`              | Join table granting a permission to a role; unique per `(roleId, permissionId)`.                        |
| `AuditLog`                    | Append-only record of sensitive organization actions with actor, target, timestamp, and safe metadata.  |
| `Department`                  | Organization-scoped structure record; unique per `(organizationId, code)`; optional employee head.      |
| `JobTitle`                    | Organization-scoped title; optional department; unique per `(organizationId, code)`.                    |
| `Employee`                    | Employment record separate from `User`; unique number, work email, and optional login per organization. |
| `EmployeeNumberCounter`       | Per-organization monotonic counter used to allocate `EMP-####` numbers atomically.                      |
| `WorkSchedule`                | Organization-scoped named schedule with time zone, working days, hours, break, grace, and active flag.  |
| `EmployeeScheduleAssignment`  | Effective-dated assignment of a schedule to an employee; inclusive dates; one open assignment max.      |
| `Holiday`                     | Organization-scoped calendar date with optional department scope and duplicate-date protection.         |
| `AttendancePolicy`            | One row per organization: full-day/half-day thresholds and non-working-day self check-in policy.        |
| `AttendanceRecord`            | One employee record per organization-local date with UTC instants and derived minutes/status.           |
| `AttendanceCorrection`        | Proposed change to a record with original/proposed snapshots, reason, decision, and reviewer.           |
| `LeaveType`                   | Organization-scoped leave category with pay, half-day, approval, and employment-type rules.             |
| `LeavePolicy`                 | Entitlement and rule template for one leave type; unique name per organization.                         |
| `LeavePolicyAssignment`       | Effective-dated employee assignment to a policy for one leave type; overlap protected.                  |
| `LeaveBalance`                | Recomputed projection of one employee/type/leave-year ledger and pending usage; never edited directly.  |
| `LeaveBalanceTransaction`     | Append-only signed-day ledger with manual credits, request usage, and compensating reversals.           |
| `LeaveRequest`                | Leave workflow record with calculation snapshot, status, reviewer history, and cancellation state.      |
| `PayrollPolicy`               | One row per organization: currency, precision, rounding, frequency, pay basis, and deduction rules.     |
| `SalaryStructure`             | Tenant-scoped named/coded structure with effective dates and activation state.                          |
| `SalaryStructureComponent`    | Ordered earning/deduction component with fixed/percentage calculation, base, applicability, sequence.   |
| `EmployeeCompensation`        | Effective-dated salary assignment revision for one employee and structure; overlap protected.           |
| `PayrollPeriod`               | Tenant-scoped payroll calendar period with name, dates, pay date, and frequency.                        |
| `PayrollRun`                  | Calculation/approval/payment workflow record with snapshotted policy settings and totals.               |
| `PayrollRunExclusion`         | Employee exclusion from a draft run with a required reason.                                             |
| `PayrollRunEmployee`          | Calculated employee row with calculation JSON snapshot, totals, adjustments net, and payment status.    |
| `PayrollAdjustment`           | Explicit earning/deduction adjustment or reversal with reason, status, and audit-safe references.       |
| `Payslip`                     | Immutable finalized payslip with snapshot JSON, unique number, and live payment projection.             |
| `MembershipStatus`            | `INVITED`, `ACTIVE`, `SUSPENDED`.                                                                       |
| `EmploymentType`              | `FULL_TIME`, `PART_TIME`, `CONTRACT`, `INTERN`.                                                         |
| `EmploymentStatus`            | `ACTIVE`, `ON_LEAVE`, `TERMINATED`.                                                                     |
| `AttendanceStatus`            | `PRESENT`, `LATE`, `HALF_DAY`, `ABSENT`, `ON_LEAVE`, `HOLIDAY`, `WEEKLY_OFF`.                           |
| `AttendanceSource`            | `WEB`, `ADMIN`, `IMPORT`.                                                                               |
| `AttendanceCorrectionStatus`  | `PENDING`, `APPROVED`, `REJECTED`.                                                                      |
| `LeaveRequestStatus`          | `DRAFT`, `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`.                                                |
| `LeaveCancellationStatus`     | `PENDING`, `APPROVED`, `REJECTED`.                                                                      |
| `LeaveBalanceTransactionType` | `OPENING`, `GRANT`, `ADJUSTMENT`, `CARRY_FORWARD`, `LEAVE_USED`, `LEAVE_REVERSAL`.                      |
| `LeaveGrantMethod`            | `MANUAL`, `ANNUAL_GRANT` (metadata only; no automatic scheduler).                                       |
| `HalfDayPeriod`               | `MORNING`, `AFTERNOON`.                                                                                 |
| `PayrollComponentType`        | `EARNING`, `DEDUCTION`.                                                                                 |
| `PayrollCalculationType`      | `FIXED`, `PERCENTAGE`.                                                                                  |
| `PayrollPercentageBase`       | `BASIC`, `GROSS_EARNINGS`.                                                                              |
| `PayrollRoundingMode`         | `HALF_UP`, `HALF_EVEN`, `FLOOR`, `CEIL`.                                                                |
| `PayrollFrequency`            | `MONTHLY`, `BIWEEKLY`, `WEEKLY`.                                                                        |
| `PayrollPayBasis`             | `CALENDAR_DAYS`, `FIXED_30_DAYS`.                                                                       |
| `PayrollRunStatus`            | `DRAFT`, `PROCESSING`, `REVIEWED`, `APPROVED`, `PAID`, `CANCELLED`.                                     |
| `PayrollPaymentStatus`        | `PENDING`, `PAID`, `FAILED`.                                                                            |
| `PayrollAdjustmentType`       | `EARNING`, `DEDUCTION`.                                                                                 |
| `PayrollAdjustmentStatus`     | `ACTIVE`, `REVERSED`.                                                                                   |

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
- Departments and job titles are organizational structure, not login identities. They are
  deactivated rather than deleted; employee foreign keys use `ON DELETE RESTRICT`, and historical
  references remain readable.
- `departments.headEmployeeId` uses `ON DELETE SET NULL`; termination also clears the reference
  explicitly inside the transaction.
- Employees reference their organization, department, job title, optional manager, optional user,
  and optional creator/updater. `Employee.userId` uses `ON DELETE SET NULL` and is unique per
  organization, so one login maps to one employee.
- `employee_number_counters` is updated with a single atomic upsert inside the employee create
  transaction. The unique constraint on `(organizationId, employeeNumber)` remains the final
  guard against abnormal collisions.
- Employee dates use PostgreSQL `date`; record timestamps use `timestamptz(3)` with
  database-generated UUIDs.
- `organizations.timezone` stores the IANA business time zone. `work_schedules` additionally carry
  their own IANA time zone for interpreting wall-clock hours. Attendance `attendanceDate` values
  are `date`; check-in/check-out instants are `timestamptz(3)`.
- `attendance_records` has a unique constraint on `(organizationId, employeeId, attendanceDate)`.
  A partial unique index enforces at most one open schedule assignment per employee, a partial
  unique index enforces one pending correction per attendance record, and a partial index supports
  missing-checkout scans.
- `attendance_records.scheduleId` references the schedule used when the record was created.
  Schedule edits and deactivation never cascade into historical records; `ON DELETE RESTRICT`
  protects a referenced schedule.
- `attendance_policies` is keyed by `organizationId` and seeded with 480 full-day minutes, 240
  half-day minutes, and non-working-day self check-in disabled. Database CHECK constraints enforce
  non-negative minutes and half-day not exceeding full-day.
- `holidays.departmentId` is nullable for organization-wide dates and uses `ON DELETE RESTRICT`.
  Partial unique indexes prevent duplicate organization-wide dates and duplicate dates within one
  department while still allowing different departments to share a date.
- `attendance_corrections` stores immutable `originalValues` and `proposedValues` JSON snapshots,
  the requester, reviewer, reason, review note, and decision timestamps. Corrections cascade only
  with their attendance record.
- The Phase 5 migration is `20261117191029_add_attendance_management`; it adds the enums, tables,
  organization time zone, constraints, indexes, policy backfill, and idempotent permission grants.
- The Phase 6 migration is `20261124151238_add_leave_management`; it adds the leave enums, tables,
  `attendance_records.leaveRequestId`, foreign keys, indexes, partial unique indexes for
  open-ended assignments, one opening ledger row per type/year, and active duplicate request
  ranges, plus CHECK constraints for quantities, signs, date ranges, half-day shape, and
  cancellation review metadata. Leave permissions are seeded idempotently at startup.
- `leave_policies` reference one `leave_types` row with `ON DELETE RESTRICT`. Policy assignments
  denormalize `leaveTypeId` for overlap checks and carry the policy, employee, and organization;
  history is preserved and rows are ended rather than deleted. A partial unique index enforces at
  most one open-ended assignment per employee and leave type.
- `leave_balances` is a projection keyed by `(organizationId, employeeId, leaveTypeId, leaveYear)`
  with `pendingBalance` and `usedBalance` non-negative CHECKs. `remainingBalance` is computed in
  DTOs rather than stored.
- `leave_balance_transactions` is append-only through the application, with signed quantities
  validated by CHECK constraints, a unique `(leaveRequestId, transactionType)` constraint so a
  request can only have one usage and one reversal entry, a unique `reversalOfTransactionId`,
  and a partial unique index allowing one opening balance per employee/type/year. Manual entry
  types require `leaveRequestId IS NULL`; usage and reversal types require it to be present.
- `leave_requests` stores immutable-ish JSON `calculation` snapshots, explicit workflow status,
  reviewer identity/timestamps/notes, cancellation request and review history, and employment and
  leave-year dates as PostgreSQL `date`. Partial unique indexes reject duplicate active ranges
  (with morning/afternoon half-days keyed distinctly), and CHECK constraints enforce valid
  half-day shape and date order.
- The Phase 7 migration is `20261220120000_add_payroll_management`; it adds the payroll enums,
  eleven tables, foreign keys, indexes, and CHECK constraints. `payroll_policies` is keyed by
  `organizationId`. `salary_structures` and `payroll_periods` have unique `(organizationId, name)`
  constraints; structures also have unique `code`, and components have unique
  `(structureId, code)`. `employee_compensations` stores exact `monthlySalary`,
  `revisionNumber`, and currency with a unique `(organizationId, employeeId, effectiveFrom)` and
  a partial unique index allowing only one open-ended revision per employee; employee and
  structure references use `ON DELETE RESTRICT`.
- `payroll_runs` snapshot currency/precision/rounding and store an unconstrained `status` checked
  by service transitions, with a partial unique index allowing at most one non-cancelled run per
  period and a unique `(periodId, runNumber)`. Exclusions are unique per `(runId, employeeId)` and
  calculated employees unique per `(runId, employeeId)`. `payroll_adjustments` form an audited
  adjustment/reversal trail with a unique `reversalOfAdjustmentId` so each entry reverses once.
  `payslips` are unique per `runEmployeeId` and `(organizationId, payslipNumber)`, with
  `ON DELETE RESTRICT` protecting issued history. CHECK constraints guard currency codes,
  precision, positive salaries/amounts, date/range ordering, non-negative totals/payable days,
  basic-component shape, cancellation reasons, and paid dates.
- `attendance_records.leaveRequestId` links auto-created `ON_LEAVE` rows to their request with
  `ON DELETE SET NULL`. Approval inserts only when no record exists for the employee/date, and
  cancellation deletes only untouched `ADMIN`/`ON_LEAVE` rows with zero minutes and no
  corrections.
- Timestamps use `timestamptz(3)`; IDs are database-generated UUIDs (`gen_random_uuid()`).
- The `@prisma/adapter-pg` pool pins every database session to `UTC` so timestamp parameters and
  results are never reinterpreted through a server-local time zone. This is required for UTC storage
  on PostgreSQL installations whose default session time zone is not UTC.
- The Phase 2 migration adds `passwordHash` safely for legacy rows by assigning an unusable
  placeholder before enforcing `NOT NULL`. Phase 1 had no account-creation path, so such rows
  are not expected; any legacy user would need a future password-reset flow.

## Frontend

Routes:

| Route                                     | Access                                          | Purpose                                                           |
| ----------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------- |
| `/login`                                  | Public only                                     | Sign in, password visibility toggle, generic errors               |
| `/register`                               | Public only                                     | Create account, organization, roles, and owner membership         |
| `/`                                       | Authenticated                                   | Overview with live readiness, active role, and access summary     |
| `/people`                                 | `employees.view`                                | Employee directory with search, filters, sort, and pagination     |
| `/people/new`                             | `employees.create`                              | Create an employee record                                         |
| `/people/:employeeId`                     | `employees.view`                                | Employee profile, lifecycle actions, and metadata                 |
| `/people/:employeeId/edit`                | `employees.update`                              | Edit an active or on-leave employee                               |
| `/people/departments`                     | `employees.view`                                | Department directory; mutations need `departments.manage`         |
| `/people/job-titles`                      | `employees.view`                                | Job-title directory; mutations need `job_titles.manage`           |
| `/attendance`                             | Attendance access                               | Today, self check-in/out, daily table, summary, and open sessions |
| `/attendance/history`                     | `attendance.self_view` / `self_check_in`        | Personal history and correction requests                          |
| `/attendance/records/:recordId`           | `attendance.view` / `manage`                    | Record detail and correction request                              |
| `/attendance/employees/:employeeId`       | `attendance.view` / `manage`                    | Employee history, assignments, admin record creation              |
| `/attendance/schedules`                   | `attendance.view` / `manage`                    | Schedule directory; mutations need `attendance.manage`            |
| `/attendance/schedules/:scheduleId`       | `attendance.view` / `manage`                    | Schedule editor, status, and assignments                          |
| `/attendance/holidays`                    | `attendance.view` / `manage`                    | Holiday calendar; mutations need `attendance.manage`              |
| `/attendance/corrections`                 | `attendance.manage`                             | Correction inbox with status filter and pagination                |
| `/attendance/corrections/:correctionId`   | `attendance.view` / `manage`                    | Correction detail and review decision                             |
| `/attendance/policy`                      | `attendance.manage`                             | Attendance thresholds and self-service policy                     |
| `/leave`                                  | Any leave permission                            | Leave overview, balances, requests, and workflow shortcuts        |
| `/leave/new`                              | `leave.self_request`                            | Self-service request with live day/balance preview                |
| `/leave/requests`                         | `leave.self_view` / `leave.self_request`        | Own request history with status filters and pagination            |
| `/leave/requests/:requestId`              | Leave access matching ownership                 | Shared request detail, calculation snapshot, and actions          |
| `/leave/balances`                         | `leave.self_view` / `leave.self_request`        | Own derived balances and ledger transactions                      |
| `/leave/inbox`                            | Leave management view/approve/create            | Filterable request inbox with detail links                        |
| `/leave/team`                             | `leave.balances.view` / `adjust` / manage       | Employee selector, balances, ledger, and manual adjustments       |
| `/leave/types`                            | `leave.types.manage` / `leave.view` / manage    | Leave type directory with create/edit and activation controls     |
| `/leave/policies`                         | `leave.policies.manage` / `leave.view` / manage | Leave policy directory                                            |
| `/leave/policies/:policyId`               | `leave.policies.manage` / `leave.view` / manage | Policy editor and assignment creation                             |
| `/leave/assignments`                      | `leave.policies.manage` / `leave.view` / manage | Effective-dated assignment directory with end action              |
| `/leave/reports`                          | `leave.reports.view` / `leave.manage`           | Pending, employee, department, and utilization reports            |
| `/payroll`                                | Any payroll permission                          | Payroll overview, policy summary, recent runs, and links          |
| `/payroll/salary-structures`              | Structure/manage/view/compensation permissions  | Salary structure directory                                        |
| `/payroll/salary-structures/new`          | `salary_structures.manage`                      | Create a salary structure and ordered components                  |
| `/payroll/salary-structures/:structureId` | Structure/manage/view/compensation permissions  | Structure editor, component list, and activation controls         |
| `/payroll/compensations`                  | Compensation view/manage or `payroll.manage`    | Assign compensation and inspect revision history                  |
| `/payroll/runs`                           | Run view/manage/process/review/approve/pay      | Periods and runs directory with period creation                   |
| `/payroll/runs/:runId`                    | Run view/manage/process/review/approve/pay      | Run detail, preview, lifecycle, exclusions, payments, adjustments |
| `/payroll/payslips`                       | Run view/manage/process/review/approve/pay      | Administrative payslip directory with run filter                  |
| `/payroll/payslips/:payslipId`            | Run view/manage/process/review/approve/pay      | Payslip detail, breakdown, adjustments, PDF and print             |
| `/payroll/me/payslips`                    | `payroll.self_view`                             | Own issued payslips with run filter                               |
| `/payroll/me/payslips/:payslipId`         | `payroll.self_view`                             | Own payslip detail, PDF download, and print view                  |
| `/payroll/reports`                        | `payroll.reports.view` / `payroll.manage`       | Summary, employee, department, component, payment, comparison     |
| `/payroll/policy`                         | Payroll view/manage/process/reports             | Payroll policy and deduction settings                             |
| `/organization`                           | Authenticated                                   | Organization overview, access snapshot, and counts                |
| `/organization/settings`                  | Authenticated                                   | Organization identity; editable with `organization.update`        |
| `/organization/members`                   | `members.view`                                  | Member directory with search                                      |
| `/organization/members/:membershipId`     | `members.view`                                  | Member detail, effective permissions, role assignment, removal    |
| `/organization/roles`                     | `roles.view`                                    | System and custom role catalog                                    |
| `/organization/roles/new`                 | `roles.manage`                                  | Create a custom role with the permission editor                   |
| `/organization/roles/:roleId`             | `roles.view`                                    | Role detail; editable with `roles.manage` and sufficient access   |
| `/design`                                 | Authenticated                                   | Living design-system reference                                    |
| `*`                                       | Authenticated                                   | Branded 404                                                       |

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
- The People area adds a directory, profile, create/edit form, department management, and
  job-title management under a shared tab layout. Directory state includes search, structural
  and lifecycle filters, sorting, page size, and previous/next pagination.
- Employee forms validate with the shared contracts before submission, show inline field errors
  from API `422` responses, and preserve unknown or optional fields safely. On create, the
  server-generated employee number is displayed after success.
- Termination uses a confirmation dialog with an explicit last-working-day date. Terminated
  profiles become read-only, show the preserved end date, and offer restore only to actors with
  `employees.update`. Restore failures (for example an inactive department) appear inside the
  dialog.
- Department and job-title screens block deactivation while active employees are assigned and
  explain why. Inactive records stay visible for history, and reactivation is a single action.
- Actors without `departments.manage` or `job_titles.manage` see read-only directories with an
  explanation rather than disabled controls alone.
- The Attendance area shares a layout with the organization time zone visible on every screen.
  The overview offers self check-in/out when the actor has self-service permissions, shows the
  daily table, summary counts, and open sessions, and links into schedules, holidays,
  corrections, and policy according to permission.
- Attendance date filters, timestamps, holiday dates, and schedule hours render in the
  organization time zone; UTC instants from the API are never interpreted with the browser's
  local zone.
- The schedule directory and detail editor validate the shared schedule contract, show working
  days, and manage assignment history and inclusive end dates through confirmation dialogs.
  Deactivation is confirmed and blocked by the server while current or future assignments exist.
- The holiday calendar is month-based with previous/next navigation, inline create/edit, optional
  department scope, and server-side duplicate-date errors surfaced in the form.
- The correction inbox filters by status and paginates; the detail view compares original and
  proposed snapshots, shows the current record, and offers approve/reject with an optional review
  note. Self requesters see the outcome in personal history rather than the management detail
  route.
- The employee attendance screen combines summary totals, a date-ranged record table, schedule
  assignment history, recent corrections, and an administrator record form. Attendance forms
  validate locally before submission and surface field-level API errors.
- Attendance loading, empty, error, and retry states are explicit; destructive or state-changing
  attendance actions use confirmation dialogs and accessible toasts; layouts remain responsive
  down to small screens.
- The Leave area shares a layout and tabs filtered by permission. Self-service screens cover
  derived balances, the ledger, request history, request detail, cancellation, and a request form
  with server-backed live day and balance preview. Management screens cover the pending inbox,
  employee balances and manual ledger adjustments, leave types, policies, effective-dated
  assignments, and pending/employee/department/utilization reports.
- Leave requests render the snapshotted working dates, excluded holidays/weekly offs, policy
  summary, projected balance, and attendance conflicts. Drafts can be saved and submitted later;
  review, cancellation, and cancellation-decision actions are shown only when the status and
  permission allow them, and self-approval is rejected by the server.
- Leave forms validate with the shared contracts, surface field-level API errors and stable
  conflict codes, and preserve entered values on failure. Date inputs stay date-only and are
  displayed without browser-local timezone shifts.
- Leave loading, empty, error, retry, and no-linked-employee states are explicit; state-changing
  actions use confirmation dialogs and accessible toasts; layouts remain responsive down to small
  screens. Reports validate date ranges before loading and degrade gracefully when optional
  employee or leave-type lookups are forbidden.
- The Payroll area shares a layout and permission-filtered tabs. The overview summarizes the
  policy, structure count, recent runs, and own payslips, and links only to screens the actor may
  open. Salary structure screens validate the shared component contract, lock component edits once
  compensation references the structure, and expose activate/deactivate controls.
- Compensation screens list employees eligible for assignment, preselect a structure, allow an
  optional end date and revision reason, show the selected structure's components, and display
  revision history with an explicit end action for open revisions.
- The periods and runs directory creates non-overlapping periods and draft runs, filters runs by
  period and status, and paginates history. The run detail screen shows totals and employee
  calculation breakdowns, live preview warnings/errors, exclusions with reasons, review/reject,
  approval, cancellation, bulk payment updates, and adjustment/reversal dialogs constrained by
  current state and permission.
- Payslip screens filter by run, paginate, display frozen breakdowns alongside current payment
  status and adjustments, download the PDF attachment, and open the print-friendly HTML view. The
  self-service scope uses only the caller's linked-employee endpoints.
- Payroll reports validate optional date ranges locally, support period and run filters, cover the
  six report tabs with explicit loading/empty/error states, and format amounts using the policy
  currency and precision. Policy settings show read-only values without `payroll.manage` and
  validate editable ranges before saving.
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
- Employee creation with server-assigned numbers, duplicate work-email conflicts, optional login
  linking, and active-membership validation.
- Employee directory search, structural and lifecycle filters, sorting, pagination, and
  tenant-scoped results.
- Manager rules: self-management, cycles, terminated managers, and cross-tenant manager IDs.
- Date-range validation, inactive department/job-title rejection, and safe DTO projections.
- Concurrent employee creation producing unique sequential numbers.
- Department and job-title creation, code normalization and conflict handling, deactivation
  blocking, history preservation, and reactivation.
- Soft termination and restore, read-only terminated records, department-head release, and
  manager clearing on restore.
- Cross-tenant access to employee, department, and job-title IDs returning `404` without leaks.
- Rollback of employee and structural writes when validation, audit, or database constraints fail.
- Attendance lifecycle: self check-in/check-out, grace-period lateness, break-adjusted worked
  minutes, full-day and half-day derivation, duplicate check-in, invalid check-out, missing
  checkout, and concurrent check-in under the organization lock.
- Effective-dated schedule lookup, schedule assignment overlap and employment-boundary validation,
  safe deactivation with current/future assignments, and historical preservation after edits.
- Organization time zone boundaries (including UTC offsets that cross midnight), holidays,
  department-scoped holidays, weekly offs, duplicate holiday dates, and non-working-day check-in
  policy.
- Terminated and pre-joining attendance rejection, cross-tenant attendance access, permission
  gates for self and management routes, and self-service ownership checks.
- Correction request, approval, rejection, unchanged values, pending uniqueness, self-approval
  rejection, transactional rollback, reviewer/timestamp retention, and audit events.
- Leave calculation across schedules, weekly offs, organization and department holidays, leave-year
  boundaries, leap days, employment joining/termination dates, half-days, maximum consecutive
  days, non-working ranges, and organization time zone boundaries.
- Leave type, policy, and assignment validation: unique codes/names, employment-type
  applicability, policy effective windows, employment boundaries, assignment overlap, open-ended
  uniqueness, and safe deactivation while in use.
- Append-only ledger behavior: opening/grant/adjustment/carry-forward entries, signed quantities,
  duplicate opening rejection, carry-forward limits, compensating reversals, derived available,
  pending, and remaining balances, and no duplicate deductions.
- Leave request lifecycle: drafts, submit-time recalculation, approval, rejection, direct and
  approval-required cancellation, cancellation rejection, self-approval rejection, invalid status
  transitions, duplicate/overlap rejection, insufficient balance, and negative-balance policy.
- Concurrency-safe submission, approval, and adjustment under the organization lock; approval
  creates ledger usage exactly once.
- Attendance integration: `ON_LEAVE` rows are created only where absent, check-in/check-out and
  corrections are preserved, conflicts are reported, and cancellation removes only untouched
  auto-created rows.
- Leave permissions and tenant isolation: self-service ownership, linked-employee requirements,
  cross-tenant identifiers returning `404`, and management permission gates.
- Transactional leave audit events and rollback of request, balance, cancellation, attendance, and
  audit writes when validation or database constraints fail.
- Payroll policy defaults and validation, salary structure component rules (one fixed basic
  earning, percentage bases, employment applicability, activation, usage lock), and compensation
  revision assignment, overlap/back-dating rejection, auto-close, ending, and termination rules.
- BigInt-scaled calculation engine coverage: fixed and percentage components, basic/gross bases,
  calendar-day and fixed-month proration, joiners/leavers, mid-period revisions, unpaid leave,
  absence and half-day de-duplication, late grace/threshold blocks, warning generation, rounding
  modes, and net-pay floor.
- Payroll periods and runs: duplicate/overlap prevention, single active run per period,
  exclusions, preview blockers/warnings, process/recalculate version increments, review/reject,
  approval and immutable payslip snapshots, cancellation guards, bulk payment updates, and
  adjusted-net protection for adjustments and reversals.
- Payslip number generation, admin and self-service directories/details, linked-employee and
  ownership checks, tenant isolation, HTML/PDF output, and payroll reports (summary, employee,
  department, components, payments including zero-count status rows, and period comparison).
- Payroll permission gates (`payroll.*`, `salary_structures.manage`,
  `employee_compensation.*`), self-approval restrictions, default-role exclusion for Admin/HR
  Manager, and transactional payroll audit events without salary or amount metadata.
- Frontend permission grouping, escalation checks, role-key derivation, navigation filtering,
  and API error mapping.
- Deterministic clock and timezone-aware integration fixtures; DB-backed suites run serially and
  reset attendance tables before organization/employee cleanup.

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

# Phase 4: create structure, then an employee
$department = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/departments `
  -ContentType 'application/json' -Body '{"name":"Engineering","code":"ENG"}' -WebSession $session
$jobTitle = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/job-titles `
  -ContentType 'application/json' -Body (@{ title = 'Senior Engineer'; code = 'SE'; departmentId = $department.data.department.id } | ConvertTo-Json) `
  -WebSession $session

$employeeBody = @{
  firstName = 'Grace'
  lastName = 'Hopper'
  workEmail = 'grace@northwind.example'
  departmentId = $department.data.department.id
  jobTitleId = $jobTitle.data.jobTitle.id
  employmentType = 'FULL_TIME'
  joiningDate = '2026-02-01'
  workLocation = 'London'
} | ConvertTo-Json
$employee = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/employees `
  -ContentType 'application/json' -Body $employeeBody -WebSession $session

# Directory and lifecycle
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/employees?search=hopper&status=ACTIVE' -WebSession $session
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/organizations/current/employees/$($employee.data.employee.id)/terminate" `
  -ContentType 'application/json' -Body '{"employmentEndDate":"2026-06-30"}' -WebSession $session
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/organizations/current/employees/$($employee.data.employee.id)/restore" `
  -ContentType 'application/json' -Body '{}' -WebSession $session

# Phase 5: organization time zone, schedule, assignment, holiday, and policy
Invoke-RestMethod -Method Patch -Uri http://localhost:4000/api/organizations/current `
  -ContentType 'application/json' -Body '{"timezone":"Asia/Kolkata"}' -WebSession $session

$scheduleBody = @{
  name = 'Standard day shift'
  timezone = 'Asia/Kolkata'
  workingDays = @(1, 2, 3, 4, 5)
  startTime = '09:00'
  endTime = '18:00'
  breakMinutes = 60
  graceMinutes = 10
} | ConvertTo-Json
$schedule = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/attendance/schedules `
  -ContentType 'application/json' -Body $scheduleBody -WebSession $session

$assignment = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/organizations/current/attendance/schedules/$($schedule.data.schedule.id)/assignments" `
  -ContentType 'application/json' `
  -Body (@{ employeeId = $employee.data.employee.id; effectiveFrom = '2026-05-01'; effectiveTo = $null } | ConvertTo-Json) `
  -WebSession $session

$holiday = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/attendance/holidays `
  -ContentType 'application/json' `
  -Body '{"name":"Company Day","date":"2026-06-01","departmentId":null}' -WebSession $session

$record = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/attendance/records `
  -ContentType 'application/json' `
  -Body (@{
    employeeId = $employee.data.employee.id
    attendanceDate = '2026-05-04'
    checkInAt = '2026-05-04T03:30:00.000Z'
    checkOutAt = '2026-05-04T12:30:00.000Z'
    source = 'ADMIN'
    notes = 'Phase 5 smoke record'
  } | ConvertTo-Json) `
  -WebSession $session

# Listing, summary, daily view, and missing checkouts
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/attendance/records?from=2026-05-01&to=2026-05-31' -WebSession $session
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/attendance/summary?from=2026-05-01&to=2026-05-31' -WebSession $session
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/attendance/daily?date=2026-05-04' -WebSession $session
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/attendance/missing-checkouts' -WebSession $session

# Correction request, then approval by a different manager
$correction = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/organizations/current/attendance/records/$($record.data.record.id)/corrections" `
  -ContentType 'application/json' `
  -Body (@{
    checkInAt = '2026-05-04T03:30:00.000Z'
    checkOutAt = '2026-05-04T13:00:00.000Z'
    status = 'PRESENT'
    notes = $null
    reason = 'Smoke test correction request.'
  } | ConvertTo-Json) `
  -WebSession $session

# A requester cannot approve their own correction, so sign in with a second
# manager account that holds attendance.manage. Member invitations are not
# part of Phase 5; provision this account through your normal seed path.
$reviewerSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$reviewerBody = @{
  email = 'reviewer@example.com'
  password = 'correct horse battery staple'
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/auth/login `
  -ContentType 'application/json' -Body $reviewerBody -WebSession $reviewerSession

Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/organizations/current/attendance/corrections/$($correction.data.correction.id)/approve" `
  -ContentType 'application/json' -Body '{"reviewNote":"Smoke test review."}' -WebSession $reviewerSession

# Phase 6: leave type, policy, assignment, opening balance, preview, request, and review
$leaveType = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/leave/types `
  -ContentType 'application/json' `
  -Body '{"name":"Annual leave","code":"ANNUAL","isPaid":true,"allowHalfDay":true,"requiresApproval":true,"applicableEmploymentTypes":["FULL_TIME"]}' `
  -WebSession $session

$policy = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/leave/policies `
  -ContentType 'application/json' `
  -Body (@{
    leaveTypeId = $leaveType.data.leaveType.id
    name = 'Standard annual leave'
    leaveYearStartMonth = 1
    annualEntitlementDays = 20
    grantMethod = 'MANUAL'
    carryForwardAllowed = $true
    maxCarryForwardDays = 5
    maxConsecutiveDays = 15
    allowNegativeBalance = $false
    requiresCancellationApproval = $true
    effectiveFrom = '2026-01-01'
    effectiveTo = $null
  } | ConvertTo-Json) `
  -WebSession $session

$leaveAssignment = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/organizations/current/leave/policies/$($policy.data.policy.id)/assignments" `
  -ContentType 'application/json' `
  -Body (@{ employeeId = $employee.data.employee.id; effectiveFrom = '2026-05-01'; effectiveTo = $null } | ConvertTo-Json) `
  -WebSession $session

Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/leave/balances/adjustments `
  -ContentType 'application/json' `
  -Body (@{
    employeeId = $employee.data.employee.id
    leaveTypeId = $leaveType.data.leaveType.id
    effectiveDate = '2026-05-01'
    transactionType = 'OPENING'
    quantity = 20
    reason = 'Smoke test opening balance'
  } | ConvertTo-Json) `
  -WebSession $session

$leavePreview = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/leave/requests/preview `
  -ContentType 'application/json' `
  -Body (@{
    employeeId = $employee.data.employee.id
    leaveTypeId = $leaveType.data.leaveType.id
    startDate = '2026-05-07'
    endDate = '2026-05-08'
    isHalfDay = $false
    halfDayPeriod = $null
    reason = 'Smoke test leave preview'
  } | ConvertTo-Json) `
  -WebSession $session

$leaveRequest = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/leave/requests `
  -ContentType 'application/json' `
  -Body (@{
    employeeId = $employee.data.employee.id
    leaveTypeId = $leaveType.data.leaveType.id
    startDate = '2026-05-07'
    endDate = '2026-05-08'
    isHalfDay = $false
    halfDayPeriod = $null
    reason = 'Smoke test leave request'
    submitNow = $true
  } | ConvertTo-Json) `
  -WebSession $session

$approvedLeave = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/organizations/current/leave/requests/$($leaveRequest.data.request.id)/approve" `
  -ContentType 'application/json' -Body '{"reviewNote":"Smoke test approval."}' -WebSession $session

Invoke-RestMethod -Uri "http://localhost:4000/api/organizations/current/leave/balances/$($employee.data.employee.id)?leaveYear=2026-2027" -WebSession $session
Invoke-RestMethod -Uri "http://localhost:4000/api/organizations/current/leave/balances/$($employee.data.employee.id)/transactions?leaveYear=2026-2027" -WebSession $session
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/leave/reports/pending' -WebSession $session
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/leave/reports/employees?from=2026-05-01&to=2026-05-31' -WebSession $session

$cancellation = Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/organizations/current/leave/requests/$($leaveRequest.data.request.id)/cancel" `
  -ContentType 'application/json' -Body '{"reason":"Smoke test cancellation."}' -WebSession $session

Invoke-RestMethod -Method Post `
  -Uri "http://localhost:4000/api/organizations/current/leave/requests/$($leaveRequest.data.request.id)/cancellation/approve" `
  -ContentType 'application/json' -Body '{"reviewNote":"Smoke test cancellation approval."}' -WebSession $session

# Phase 7: payroll policy, structure, compensation, period, run, lifecycle, payment, reports
Invoke-RestMethod -Method Patch -Uri http://localhost:4000/api/organizations/current/payroll/policy `
  -ContentType 'application/json' `
  -Body '{"currency":"INR","currencyPrecision":2,"roundingMode":"HALF_UP","frequency":"MONTHLY","payBasis":"CALENDAR_DAYS","fixedMonthDays":30,"absenceDeductionEnabled":true,"lateDeductionEnabled":false,"lateGraceMinutes":10,"lateOccurrencesPerDay":3,"unpaidLeaveDeductionEnabled":true}' `
  -WebSession $session

$structureBody = @{
  name = 'Standard structure'
  code = 'STD'
  description = 'Smoke test salary structure'
  effectiveFrom = '2026-01-01'
  effectiveTo = $null
  components = @(
    @{
      name = 'Basic salary'
      code = 'BASIC'
      type = 'EARNING'
      calculationType = 'FIXED'
      amount = 0
      percentage = 0
      percentageBase = $null
      isBasic = $true
      prorationEligible = $true
      appliesToEmploymentTypes = @('FULL_TIME')
      sequence = 1
      isActive = $true
      notes = $null
    }
  )
} | ConvertTo-Json -Depth 5
$structure = Invoke-RestMethod -Method Post `
  -Uri http://localhost:4000/api/organizations/current/payroll/salary-structures `
  -ContentType 'application/json' -Body $structureBody -WebSession $session

$compensation = Invoke-RestMethod -Method Post `
  -Uri http://localhost:4000/api/organizations/current/payroll/employee-compensations `
  -ContentType 'application/json' `
  -Body (@{
    employeeId = $employee.data.employee.id
    salaryStructureId = $structure.data.structure.id
    monthlySalary = 30000
    effectiveFrom = '2026-05-01'
    effectiveTo = $null
    changeReason = 'Smoke test initial compensation'
  } | ConvertTo-Json) `
  -WebSession $session

$payrollPeriod = Invoke-RestMethod -Method Post `
  -Uri http://localhost:4000/api/organizations/current/payroll/periods `
  -ContentType 'application/json' `
  -Body '{"name":"May 2026","startDate":"2026-05-01","endDate":"2026-05-31","payDate":"2026-06-01"}' `
  -WebSession $session
$run = Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/organizations/current/payroll/runs `
  -ContentType 'application/json' -Body (@{ periodId = $payrollPeriod.data.period.id } | ConvertTo-Json) `
  -WebSession $session
$runId = $run.data.run.id

Invoke-RestMethod -Uri "http://localhost:4000/api/organizations/current/payroll/runs/$runId/preview" -WebSession $session
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/organizations/current/payroll/runs/$runId/process" -WebSession $session
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/organizations/current/payroll/runs/$runId/review" `
  -ContentType 'application/json' -Body '{"note":"Smoke test review."}' -WebSession $session
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/organizations/current/payroll/runs/$runId/approve" `
  -ContentType 'application/json' -Body '{"note":"Smoke test approval."}' -WebSession $session

$payslips = Invoke-RestMethod -Uri "http://localhost:4000/api/organizations/current/payroll/payslips?runId=$runId" -WebSession $session
$payslipId = $payslips.data.payslips[0].id
Invoke-RestMethod -Uri "http://localhost:4000/api/organizations/current/payroll/payslips/$payslipId" -WebSession $session
Invoke-WebRequest -Uri "http://localhost:4000/api/organizations/current/payroll/payslips/$payslipId/pdf" -WebSession $session -OutFile './payslip.pdf'
Invoke-RestMethod -Method Patch -Uri "http://localhost:4000/api/organizations/current/payroll/runs/$runId/payments" `
  -ContentType 'application/json' `
  -Body (@{
    payments = @(@{
      employeeId = $employee.data.employee.id
      paymentStatus = 'PAID'
      paymentDate = '2026-06-01'
      paymentReference = 'NEFT-SMOKE-001'
      paymentNotes = $null
    })
  } | ConvertTo-Json -Depth 4) `
  -WebSession $session

Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/payroll/reports/summary' -WebSession $session
Invoke-RestMethod -Uri 'http://localhost:4000/api/organizations/current/payroll/reports/payments' -WebSession $session

# Revoke the session
Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/auth/logout -WebSession $session
```

Self check-in/out is exercised with an employee login linked to an employee profile and granted
`attendance.self_check_in` / `attendance.self_view`; the owner account used above is not linked to
an employee and therefore has no self-service record to check in. Correction review is intentionally
blocked for the requester and for the employee on the record, so approval uses a second manager
account provisioned through the local seed path.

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

### Phase 4 people walkthrough

1. Sign in as an owner or HR Manager and open **People**. Confirm the directory loads with the
   tabs **Directory**, **Departments**, and **Job titles**.
2. Open **Departments**, create `Engineering` / `ENG`, then create a second department and
   deactivate/reactivate it. Confirm the status badge and that history remains visible.
3. Open **Job titles**, create `Senior Engineer` / `SE` linked to Engineering. Create an
   organization-wide title with no department.
4. Return to **Directory** and choose **New employee**. Confirm the structure selectors list only
   active departments and titles, and that the work-email field is required.
5. Create an employee. Confirm a toast appears, the profile opens, and the generated number is
   `EMP-0001` (then `EMP-0002`, and so on).
6. Create a second employee and assign the first as manager. Try to make the first report to the
   second; confirm the cycle is rejected with a clear error.
7. Try to create another employee with a duplicate work email, a terminated manager, and an end
   date before the joining date. Confirm each error is field-specific or explained safely.
8. Search the directory by name, email, employee number, department, and job title. Combine
   filters, change sort order and page size, and page through results.
9. Open an employee profile. Confirm department, job title, manager, type, status, dates, work
   location, linked login, and created/updated metadata are read-only projections.
10. Terminate an employee with a last working day. Confirm the record stays in the directory,
    the profile is read-only, and any department they led no longer lists them as head.
11. Attempt to edit the terminated employee by URL and via the API. Confirm `EMPLOYEE_TERMINATED_READ_ONLY`.
    Deactivate their department or job title, then attempt restore. Confirm the restore is
    blocked until the structure is active again.
12. Reactivate the structure, restore the employee, and confirm the status returns to Active with
    no end date. If their manager was terminated in the meantime, confirm the manager is cleared.
13. Deactivate a department with an active employee. Confirm the action is blocked with a count.
    Terminate or reassign the employee, then deactivate successfully.
14. Sign in as a role with `employees.view` but without `employees.create`, `departments.manage`,
    or `job_titles.manage`. Confirm the directory is readable and structural screens are read-only.
15. In a second organization, attempt to open an employee, department, and job-title ID from the
    first organization by URL. Confirm a not-found response with no leaked data.
16. Confirm employees, departments, job titles, and their audit events appear in the database
    after each mutation, and that a failed validation leaves no partial row or audit entry.

### Phase 5 attendance walkthrough

1. Sign in as an owner or HR Manager and open **Attendance**. Confirm the header shows the
   organization time zone and the overview exposes today's schedule, self-service controls (when
   the account is linked to an employee), summary counts, the daily table, and open sessions.
2. Open **Organization → Settings** and confirm the IANA time zone selector. Change it, save, and
   verify attendance dates and displays use the new organization-local boundary.
3. Open **Attendance → Schedules**, create `Standard day shift` with Monday–Friday,
   `09:00–18:00`, a 60-minute break, and a 10-minute grace period. Confirm the directory shows the
   schedule as active with zero assignments.
4. Open the schedule and assign an active employee effective from their joining date (or earlier
   than today). Confirm the assignment appears as current. Attempt a second overlapping assignment
   and confirm `SCHEDULE_ASSIGNMENT_OVERLAP`. Attempt an assignment before the joining date and
   confirm the employment-boundary error.
5. Attempt to deactivate the schedule while the open assignment exists. Confirm the server blocks
   it and explains the current/future assignments. End the assignment with an inclusive end date,
   then deactivate successfully.
6. Open **Attendance → Holidays**, add an organization-wide holiday, then add a department-scoped
   holiday on a different date. Attempt to add a duplicate date for the same scope and confirm
   `HOLIDAY_DATE_IN_USE`. Attempt the same date for a different department and confirm it is
   allowed. Confirm the calendar renders in the organization time zone.
7. Link a login to an employee, grant the Employee role (or a custom role with
   `attendance.self_check_in` and `attendance.self_view`), and sign in as that user in a private
   window. Confirm **Attendance** shows today's schedule and enables check-in.
8. Check in. Confirm the record opens with `PRESENT` or `LATE` based on the grace period, and that
   a second check-in returns `ATTENDANCE_DUPLICATE_CHECK_IN`. Check out and confirm worked minutes
   deduct the 60-minute break, late minutes apply only after grace, and a short day becomes
   `HALF_DAY`.
9. Refresh the daily table and employee history as the manager. Confirm the record, totals, and
   open/missing-checkout state match. Confirm the self user sees only their own history and cannot
   open another employee's record by URL or API identifier.
10. Check in without checking out. Confirm the overview and missing-checkout list show the open
    session, and that the self history offers a correction request for it.
11. As the employee, request a correction with a required reason and a proposed checkout. Confirm
    the request appears as pending and a second pending request for the same record is rejected.
    Attempt to approve your own request and confirm `ATTENDANCE_SELF_APPROVAL`.
12. As the manager, open **Attendance → Corrections**, review the original and proposed snapshots,
    and approve with a review note. Confirm the record is recalculated through the rules engine,
    the reviewer and timestamps are retained, the employee sees the decision in personal history,
    and an attendance correction audit event exists.
13. Submit another correction and reject it. Confirm the original record is unchanged and the
    rejection is audited.
14. Edit the schedule's hours and confirm existing attendance minutes do not change. Deactivate a
    schedule with only historical assignments and confirm history remains readable.
15. Sign in as a role without attendance permissions. Confirm the navigation entry is hidden and
    direct API calls return `403`. In a second organization, open a schedule, record, holiday, and
    correction identifier from the first organization by URL and confirm `404` with no leaked data.
16. Confirm the database contains attendance records, corrections, assignments, holidays, policy
    changes, and their audit events. Confirm a failed validation or correction approval leaves no
    partial row or audit entry.

### Phase 6 leave walkthrough

1. Sign in as an owner or HR Manager and open **Leave**. Confirm the overview shows self-service
   balances and request shortcuts for a linked employee, management counts, and links into the
   inbox, team balances, configuration, and reports according to permission.
2. Open **Leave → Types**, create `Annual leave` / `ANNUAL` with approval and half-days enabled,
   then edit it. Attempt a duplicate code and confirm the field-level conflict. Deactivate a type
   with no assignments and confirm history remains visible.
3. Open **Leave → Policies**, create a policy for the type with a leave-year start month,
   entitlement, consecutive-day limit, negative-balance setting, cancellation-approval setting,
   and effective dates. Confirm the policy detail screen shows its rules and assignments.
4. Open **Leave → Assignments** or the policy detail and assign the policy to an employee effective
   from their joining date. Attempt an overlapping assignment, an assignment before joining, and
   an assignment outside the policy window; confirm each conflict is explained. End an assignment
   with an inclusive end date.
5. Open **Leave → Team**, select the employee, and post an opening balance. Confirm the balance
   card shows available, pending, and remaining days and the ledger shows the opening entry.
   Attempt a second opening entry for the same type/year and confirm `LEAVE_OPENING_BALANCE_EXISTS`.
   Add a signed adjustment and confirm a negative available balance is blocked unless the policy
   permits it.
6. Open **Leave → Request leave** as a linked employee. Choose the type and dates, and confirm the
   live preview excludes holidays and weekly offs, reports half-day and leave-year errors, and
   shows the projected balance. Save a draft, reopen it from **My requests**, and submit it.
7. Confirm **My requests** filters by status and paginates, and the request detail shows the
   calculation snapshot, working dates, policy summary, and status history. Attempt an overlapping
   or duplicate request and confirm the conflict.
8. Sign in as a manager who is not the requesting employee and open **Leave → Inbox**. Approve the
   pending request with a review note. Confirm the status becomes approved, the balance usage entry
   appears once, and `ON_LEAVE` attendance rows exist only for working dates without existing
   records. Attempt self-approval with an account linked to the employee and confirm
   `LEAVE_SELF_APPROVAL`.
9. Open **Attendance** for the approved dates and confirm existing check-in/check-out or corrected
   records are unchanged and surfaced as conflicts. Reject a second request and confirm no ledger
   usage is written.
10. Cancel a pending request and confirm it becomes cancelled directly. Approve a request whose
    policy requires cancellation approval, then request cancellation; confirm it stays approved
    with a pending cancellation until a different reviewer approves it. Confirm approval writes a
    compensating `LEAVE_REVERSAL` entry and removes only untouched auto-created `ON_LEAVE` rows;
    reject another cancellation and confirm the leave remains approved.
11. Open **Leave → Reports** and check pending, employee, department, and utilization views with
    valid date ranges and optional filters. Confirm invalid ranges are rejected before loading and
    a forbidden leave-type lookup does not block the report.
12. Sign in as an employee with only self permissions. Confirm management tabs are hidden, own
    balances/requests/detail/cancellation work, another employee identifier returns `403`, and
    direct management API calls return `403`. In a second organization, open leave type, policy,
    assignment, balance, and request identifiers from the first organization by URL and confirm
    `404` with no leaked data.
13. Confirm leave types, policies, assignments, ledger entries, requests, cancellations, attendance
    links, and their audit events exist in the database after each action, and that a failed
    validation or approval leaves no partial ledger, request, attendance, or audit row.

### Phase 7 payroll walkthrough

1. Sign in as an owner (or a role holding the required payroll permissions) and open **Payroll**.
   Confirm the overview summarizes the policy, structures, recent runs, and own payslips (for a
   linked employee), with links filtered to the actor's permissions.
2. Open **Payroll → Policy & settings**, adjust currency, precision, rounding, pay basis, fixed
   month days, and deduction switches, and save. Confirm a non-manager sees read-only values and
   that a direct `PATCH` from another role returns `403`.
3. Open **Payroll → Salary structures**, create a structure with one fixed basic earning and a
   percentage earning/deduction, then activate/deactivate it. Attempt a second basic component,
   an invalid component shape, or duplicate code/name and confirm the field or conflict error.
   Assign it to an employee, then confirm component edits are locked while descriptive metadata
   remains editable and deactivation is blocked while active compensation exists.
4. Open **Payroll → Employee compensation**, select an active employee and structure, set a
   monthly salary and effective date, and save. Confirm revision numbers advance, the previous
   open revision closes automatically, overlapping or outside-employment revisions are rejected,
   and ended revisions can be inspected in history.
5. Open **Payroll → Periods & runs**, create a non-overlapping period, then start a draft run.
   Confirm duplicate names/dates and overlapping periods are rejected, and a second non-cancelled
   run for the same period returns `PAYROLL_RUN_DUPLICATE`.
6. Open the run detail. Confirm the preview shows per-employee calculations, errors, warnings, and
   `canProcess`; exclude an employee with a reason and confirm the preview excludes them. Process
   the run (or recalculate) and confirm `calculationVersion`, totals, and snapshots update only
   while the run remains draft/processing.
7. Mark the run reviewed, reject it with a reason, re-process it, and review it again. Confirm
   rejection returns it to draft and clears calculated employees. Approve with a different
   reviewer holding `payroll.approve`; confirm its self-review/self-employee guard blocks
   non-owner self-approval with `PAYROLL_SELF_APPROVAL` and that approval issues payslips.
8. On the approved run, record a manual payment status (`PAID` with date/reference, `FAILED` with
   note) and confirm paid entries cannot revert and all-paid runs become `PAID`. Add an earning or
   deduction adjustment, attempt one that would make adjusted net negative (blocked), then reverse
   an adjustment and confirm the opposing entry and `REVERSED` status.
9. Open **Payroll → Payslips** (and **My payslips** as the linked employee). Confirm the run filter,
   frozen breakdown, payment status, and adjustment trail. Download the PDF and open the print
   view; confirm a self-service user cannot open another employee's payslip (`403`).
10. Open **Payroll → Reports** and switch through summary, employee, department, component,
    payment status (including zero-count rows), and comparison views with period/date filters.
    Confirm invalid date ranges are rejected before loading and a non-report role gets `403`.
11. Change the salary, structure, policy, attendance, or leave after approval and confirm the
    approved run, payslips, PDF/print output, and reports still reflect the frozen snapshot while
    payment status and adjustments reflect current entries.
12. Sign in as an Admin or HR Manager (no payroll permissions) and confirm payroll navigation and
    routes are hidden/denied. In a second organization, open structure, compensation, period, run,
    payslip, and adjustment identifiers from the first organization and confirm `404` without
    leaked data.
13. Confirm payroll policy, structures, compensations, periods, runs, exclusions, employees,
    adjustments, payslips, and audit events exist in the database after each successful action,
    that failed validation leaves no partial row or audit entry, and that audit metadata contains
    no salary or amount values.

## Phase 7 boundaries

Out of scope by design:

- Bank account validation, direct deposit/ACH/NEFT/SEPA integrations, payment gateways, payment
  reconciliation, and automatic disbursement. Payment status and references are manually tracked.
- Statutory payroll engines: tax slabs, income tax/TDS, provident fund, ESI, professional tax,
  gratuity, bonus, minimum-wage or jurisdiction-specific rates, contribution ceilings, filing
  formats, challans, and compliance reporting. Component names are user-defined labels only.
- Payroll scheduling, automatic period creation, automatic run processing, and automatic
  accrual/remittance jobs. Periods and runs are created explicitly.
- Benefits administration, reimbursements, loans/advances, expense claims, overtime pay, shift
  differentials, and leave encashment. Overtime/night-shift currency calculations are not modeled.
- Multi-currency runs within one organization policy, per-employee currency overrides, exchange
  rates, and currency conversion. Amounts are stored in the policy currency.
- Retroactive recalculation of approved/paid runs. Corrections happen only through explicit
  adjustments and reversals with audit history; payslips remain frozen snapshots.
- Attendance/leave imports and third-party HRMS integrations; attendance and approved leave are
  read from Phase 5/6 records only.
- Email, SMS, push, or calendar delivery of payslips. Downloads and print views are browser/API
  outputs only.
- Multiple simultaneous roles per membership. Memberships carry one role.
- Audit-log read/export APIs and retention automation.
- Self-hosted employee invitations, email verification, and email delivery.
- Employee deletion. Employees are soft-terminated and restored; structural records, schedules,
  holidays, leave types, leave policies, salary structures, and periods are deactivated or
  retained rather than deleted.
- Password reset, MFA, SSO, and active-session/device management UI.
- Shared rate-limit storage for multi-instance deployments.
- Cross-site API deployment without an additional CSRF mechanism.

The boundaries are intentionally explicit rather than simulated.

## Repository hygiene

- `.env`, generated Prisma output, and all build output are ignored.
- `package-lock.json` and migrations are committed.
- The only credentials in the repository are explicitly disposable local Compose defaults in
  `.env.example` and CI. No production secrets are committed.
