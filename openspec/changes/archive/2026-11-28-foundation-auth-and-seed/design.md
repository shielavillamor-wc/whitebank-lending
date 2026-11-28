# Design

## Context

`apps/api` is a fresh NestJS scaffold with no database, auth or modules. Installed dependency majors have drifted from the reference stack: `typeorm@1.x`, `@nestjs/typeorm@12`, `@nestjs/config@12` and `@nestjs/swagger@12` sit on `@nestjs/core@11`. Postgres runs locally through `docker compose` (`pnpm db:up`) and in CI as a service container. The scope and motivation are in proposal.md, and the behavior is defined in `specs/`.

## Goals / Non-Goals

**Goals:**
- A schema the later changes (applications, decisions, booking) extend through migrations, without rework.
- One authorization mechanism that every later endpoint reuses, safe by default.
- Deterministic seed data so tests and the video demo are reproducible.

**Non-Goals:**
- Refresh tokens, logout or revocation, password reset, MFA or SSO.
- Branch or attribute-based access (ABAC). Role checks only in this change. Case-level checks such as "an officer only sees assigned cases" arrive with applications.
- Decision, booking or disbursement tables (added by their own changes).

## Decisions

### D1. Align versions to the reference stack before adding code
Pin `typeorm@^0.3`, `@nestjs/typeorm@^11`, `@nestjs/config@^4`, `@nestjs/swagger@^11` and `@nestjs/throttler@^6` to match NestJS 11.
- *Alternative:* keep the 12.x and 1.x majors. Rejected because the participant guide fixes TypeORM 0.3, and mixed majors risk peer-dependency breakage mid-sprint.

### D2. Integer centavos everywhere; strings on the wire (ADR 0002)
Money columns are `bigint` (`*_centavos`). A TypeORM transformer maps them to JS `bigint` in the domain. Response DTOs convert them to **integer strings** (`"15000000"`) in `*Centavos` fields, so the backoffice never holds money as a JS `number` and `JSON.stringify` never sees a `bigint`. `Money` in `@whitebank/core` is the only place arithmetic happens. Rates are stored in `rate_by_grade jsonb` as **decimal strings** exactly as configured (`"2.0"` stays `"2.0"`). They are validated by regex, returned verbatim and parsed into `decimal.js` only for calculation.
- *Alternative:* `numeric(18,2)` pesos. Rejected because integer centavos make reconciliation exact and simpler to test (Engineering Standard 2).
- *Alternative:* JSON numbers. Rejected because they push money into JS `number` on the client, against AGENTS.md.

### D3. Stateless JWT bearer tokens with a global guard pair (ADR 0003)
`POST /auth/login` checks the password against each user's bcrypt hash. The seed hashes `DEMO_PASSWORD` for every account. It signs an HS256 JWT (`sub`, 8 h expiry) using `JWT_SECRET`.
- **Secrets:** `DEMO_PASSWORD` has a committed demo default (`whitebank-demo` in `.env.example`) because reviewers must be able to sign in, and it only guards synthetic data. `JWT_SECRET` has **no default**: the app refuses to start without it.

Two global guards run in order:
1. `JwtAuthGuard` skips routes marked `@Public()`. Otherwise it requires a valid token and loads the user row. A missing or inactive user (`is_active = false`) gets 401.
2. `RolesGuard` reads `@Roles(...)` metadata and checks the **stored** role, not a token claim. **No metadata means 403** (deny by default), with detail `Your role (<ROLE>) is not permitted to perform this action.`

Reloading per request makes role changes and deactivation take effect immediately.
- *Alternative:* session cookies. Rejected because bearer tokens are simpler for API-level tests and for the challenge's "equivalent submission through an API".
- *Alternative:* per-controller guards. Rejected because a forgotten guard would leave an endpoint open.

### D4. Role enum lives in `packages/core`
`Role = LOAN_OFFICER | APPROVER | LOAN_OPERATIONS | LOAN_OPS_SUPERVISOR | COMPLIANCE`, shared by the API and the backoffice so the UI can mirror (not enforce) permissions. Approver authority is stored on the user: `authority_limit_centavos` and `approvable_grades text[]`. It is read by the approval change.

### D5. Global problem+json exception filter
One `ProblemDetailsFilter` maps:
- `HttpException` to `{type, title, status, detail, instance}`
- class-validator failures (through a custom `ValidationPipe` `exceptionFactory`) to 400 with `errors[]`
- anything else to a generic 500, logged server-side

The `type` URIs are `https://whitebank.local/problems/<slug>`.

### D6. Schema (migration `0001-foundation`)
- `staff_user`: id uuid, username unique, display_name, role, password_hash, is_active bool default true, authority_limit_centavos bigint null, approvable_grades text[] null
- `applicant`: id uuid, full_name, date_of_birth date, employer, government_id (stored; never serialized), declared_income_centavos, verified_income_centavos null, obligations_centavos, customer_since date null, bureau_file enum(FULL, THIN, NONE), sanctions_flag bool, existing_default bool
- `loan_product`: code pk, name, min/max_amount_centavos, min/max_tenor_months, auto_approval_limit_centavos, rate_by_grade jsonb (decimal strings), config_version
- `loan_application`: id uuid, reference unique (`APP-nnnn`), applicant_id fk, product_code fk, product_config_version, amount_centavos, tenor_months, status, created_by fk, created_at, updated_at, version int (optimistic lock). The table only, with no endpoints yet.
- `case_activity`: id bigserial, application_id fk, actor_id fk null (null = system), actor_role, action, detail jsonb, created_at. Append-only by convention in this change, which writes no activity rows. The append-only DB trigger is deferred to the application-capture change, the first one that writes activity (tracked in tasks.md "Workflow follow-up").

`synchronize` is off. Migrations run through `pnpm --filter @whitebank/api migration:run`.

### D7. Idempotent seed script
`pnpm --filter @whitebank/api seed` upserts on natural keys (username, product code, applicant full name plus date of birth). Dates of birth are chosen so the stated ages hold from 2026-11-28 through Demo Day (2026-12-11). Age is computed against an injectable `Clock` so tests can pin "today".

### D8. Test strategy
- **Unit (Jest):** RolesGuard metadata handling, Money helper, age calculation, problem filter mapping.
- **API e2e (Jest + supertest):** against a real Postgres test database (`TEST_DATABASE_URL`), migrated and seeded once per run, with the `Clock` pinned to 2026-11-28. This covers every spec scenario end to end, including the `application/problem+json` content type and the 400, 401, 403 and 500 paths through the real pipe and filter wiring. The 500 path uses a test-only throwing route.

## Risks / Trade-offs

- [Shared demo password] → Demo-only, it guards synthetic data. Its default is committed in `.env.example` on purpose so reviewers can sign in. The README and design notes label it as replacing SSO and MFA. `JWT_SECRET` is never committed and has no default.
- [JWT cannot be revoked before expiry] → The guard re-reads the user per request, so deleting or changing a user takes effect immediately. The 8 h expiry limits exposure.
- [e2e tests need Postgres] → The CI service container plus `pnpm db:up` locally. Tests fail fast with a clear message if the database is unreachable.
- [Clients must parse integer-string money] → The backoffice uses a single shared parser from `@whitebank/core`, so no client code converts money to `number`.
- [Tests that mutate seeded users] → Role-change and deactivation tests run against dedicated test-only users created in the test, so seeded accounts stay untouched and test order doesn't matter.
- [Downgrading dependency majors] → Done first, before any code depends on them, and the build is verified immediately.

## Migration Plan

Greenfield, so there's no data migration. Deploy steps: run migrations, then the seed. Rollback is `migration:revert`.

## Open Questions

- The dev environment target (host, URL, credentials) has not been received. It affects deployment config only, not the specs or tasks of this change.
