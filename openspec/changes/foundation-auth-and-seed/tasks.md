# Tasks

## 1. Dependencies and database setup

- [x] 1.1 Pin `typeorm@^0.3`, `@nestjs/typeorm@^11`, `@nestjs/config@^4`, `@nestjs/swagger@^11`, `@nestjs/throttler@^6`; add `@nestjs/jwt`, `bcryptjs`, `supertest`. Verify `pnpm install` and `pnpm build` succeed with no peer-dependency errors
- [x] 1.2 Add `ConfigModule` with validated env (`DATABASE_URL`, `JWT_SECRET` required with no default, `DEMO_PASSWORD`, `API_PORT`), TypeORM data source (`synchronize: false`) and `migration:run` / `migration:revert` / `seed` scripts; update `.env.example` (`DEMO_PASSWORD=whitebank-demo`, placeholder `JWT_SECRET`). Verify the app refuses to start without `JWT_SECRET` and `migration:run` connects
- [x] 1.3 Add `GET /health` marked public. Verify with an e2e test returning 200 without a token (part of scenario "Public endpoint")

## 2. Shared domain (`packages/core`)

- [x] 2.1 Add `Role` enum and `Money` helpers per ADR 0002 (centavos `bigint`, to/from integer string, peso formatting, rate-string validation, half-up interest rounding via decimal.js). Verify unit tests cover ₱1,000,000.00 formatting, integer-string round-trip, rejection of fractional centavos and malformed rate strings, and half-up rounding at .5 centavo
- [x] 2.2 Add `ageOn(dateOfBirth, today)` and a `Clock` interface. Verify unit tests cover the day-before, on and after birthday cases

## 3. Schema and seed

- [x] 3.1 Create entities and migration `0001-foundation` for `staff_user` (incl. `is_active`), `applicant`, `loan_product`, `loan_application`, `case_activity` (design D6) with the bigint transformer. Verify `migration:run` then `migration:revert` succeed on a clean database
- [x] 3.2 Write the idempotent seed (5 staff users, 5 applicants with masked-able government IDs, product `PL` v6 with rate strings). Verify an e2e test runs the seed twice and asserts each username, applicant and product exists exactly once (scenario "Re-running the seed does not duplicate accounts")

## 4. Error contract

- [x] 4.1 Implement global `ProblemDetailsFilter` and `ValidationPipe` exceptionFactory (design D5). Verify unit tests for the mapping, plus e2e tests through the real app for "Validation error body" (content type, `errors[]`) and "Errors never leak internals" (test-only throwing route; no stack or SQL text)

## 5. Authentication and authorization

- [x] 5.1 Implement `POST /auth/login` (bcrypt check, inactive users rejected, HS256 JWT, 8 h expiry) and `@Public()`. Verify e2e tests for "Successful sign-in", "Wrong password", "Unknown username" (identical detail) and "Incomplete sign-in request"
- [x] 5.2 Implement global `JwtAuthGuard` + `RolesGuard` (deny-by-default, stored role and active status reloaded per request, ADR 0003 403 detail). Verify e2e tests for "Missing token", "Expired or tampered token", "Endpoint with no declared roles" (test-only controller), "Public endpoint", "Role change applies to an existing token" and "Deactivated user locked out" (using test-only users created in the test, so seeded accounts stay untouched)
- [x] 5.3 Implement `GET /auth/me` returning id, username, displayName, role, authorityLimitCentavos and approvableGrades. Verify e2e tests for "Identity returned for a valid token", "Seeded accounts exist with their roles" (all 5 users) and "Approver authority is exposed"

## 6. Products and applicants

- [x] 6.1 Implement `GET /products` and `GET /products/:code` for all roles with string-encoded money and verbatim rate strings. Verify e2e tests for "Product limits returned exactly", "Pricing by grade returned exactly as configured", "Money fields are integer strings", "List products", "Unknown product code" and "Unauthenticated product request"
- [x] 6.2 Implement `GET /applicants` and `GET /applicants/:id` (ParseUUIDPipe) for `LOAN_OFFICER`, `APPROVER`, `COMPLIANCE`, serializing the spec's field list, `governmentIdMasked` only and age from the injected `Clock`. Verify e2e tests (Clock pinned to 2026-11-28) for "Demo applicants present", "F1 applicant attributes", "F2 applicant attributes", "Knockout and referral applicants", "Officer reads an applicant", "Loan operations denied" (list and by id), "Loan operations supervisor denied", "Role not allowed", "Unknown applicant id", "Malformed applicant id" and "Masked ID in responses"

## 7. Documentation and integration

- [x] 7.1 Document seeded accounts, demo password, env vars and the role/endpoint matrix in `README.md`, linking ADR 0002 and ADR 0003. Verify the README commands run as written against a fresh database
- [ ] 7.2 Update CI to set `JWT_SECRET`/`TEST_DATABASE_URL` and run e2e tests against the Postgres service. Verify the GitHub Actions run passes on the change branch

## Workflow follow-up

- Owner sign-off on ADR 0002 and ADR 0003 (currently *Proposed*).
- Add the append-only trigger on `case_activity` in the application-capture change.
- Run `/spec-review` and `/wb-code-review` until clean; archive the change and confirm `openspec/specs/{staff-access,loan-products,applicant-records}/spec.md` exist.
