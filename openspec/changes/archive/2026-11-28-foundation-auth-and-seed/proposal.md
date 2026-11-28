# Proposal

## Why

Every later slice (application capture, decisioning, referral review, booking) depends on knowing *who* is acting and *what they may do*, and on a consistent set of synthetic staff, applicants and products to demo F1 and F2 against. The challenge scores backend-enforced role boundaries (Req 1.1 Staff access, Req 1.2 Backend permissions), so the access model must exist and be tested before any lending action is built on it.

## What Changes

- Add PostgreSQL persistence to `apps/api` with versioned migrations, and a base schema for staff users, applicants, loan products, applications and case activity history. Money columns use integer centavos.
- Seed synthetic demo data that can be re-run:
  - Staff: Paolo Tan (loan officer), Rina Aquino (approver; authority ₱1,000,000, grades A–C), Marco Bautista (loan operations, booking maker), Ella Reyes (loan operations supervisor, booking checker), Diane Yu (compliance, read-only).
  - Applicants: Maria Santos, Joel Reyes, Ramon Cruz, Nico Villareal, Liza Navarro.
  - Product: Personal Loan `PL` (₱20,000–₱500,000; 6–36 months; auto-approval limit ₱300,000; add-on rate A 1.2 / B 1.4 / C 1.6 / D 1.8 / E 2.0 % per month; config version v6).
- Add demo sign-in: `POST /auth/login` (seeded username + shared demo password) returns a signed, expiring bearer token. `GET /auth/me` returns the signed-in user, role and authority.
- Enforce authorization in the API, denying by default. Every endpoint requires a valid token and an explicitly allowed role unless it is marked public, so an endpoint that forgets to declare roles is unreachable.
- Add a public `GET /health` endpoint for deployment checks.
- Return errors as RFC 9457 `application/problem+json` for 400 (validation), 401 (unauthenticated) and 403 (forbidden).
- Add read endpoints `GET /products`, `GET /products/:code` and `GET /applicants`, `GET /applicants/:id`, each limited to the roles that need them.

## Capabilities

### New Capabilities
- `staff-access`: Demo sign-in, token-based identity, seeded staff roles, deny-by-default role authorization and the problem+json error contract for auth failures.
- `loan-products`: Read access to configured loan products, including amount and tenor limits, auto-approval limit, pricing by grade and config version.
- `applicant-records`: Read access to seeded applicant (party) records with the synthetic attributes later used by decisioning: age, employer, declared and verified income, obligations, bureau file type, sanctions and default flags.

### Modified Capabilities
- None (no existing specs).

## Impact

- **Code:** `apps/api` (new modules for auth, users, products, applicants, plus database config, migrations and seed); `packages/core` (role enum and money helpers shared with the backoffice).
- **Dependencies:** adds `@nestjs/jwt`, `bcryptjs` and `supertest`. Pins `typeorm@^0.3`, `@nestjs/typeorm@^11`, `@nestjs/config@^4`, `@nestjs/swagger@^11` and `@nestjs/throttler@^6` to the reference stack (NestJS 11, TypeORM 0.3).
- **Decisions recorded:** ADR 0002 (money as integer centavos, strings on the wire, rounding rule) and ADR 0003 (deny-by-default authorization), both *Proposed* and awaiting owner sign-off.
- **Infrastructure:** requires PostgreSQL (local `docker compose`, CI service container).
- **Out of scope:** application capture and validation, decisioning, referral review, approval, booking and the backoffice sign-in UI. Each comes in a later change.
- **Assumptions (brief silent):**
  - Booking maker-checker needs a fourth role, loan operations supervisor, as the PRD's maker-checker table describes.
  - A compliance read-only user is seeded now for the audit views to come.
  - A shared demo password with signed tokens stands in for backoffice SSO and MFA (LND-PLT-001). This limitation will be documented.
  - Applicant bureau and sanctions attributes are stored on the seeded applicant to drive the simulated bureau and AML services added later.
- **Traceability:** Req 1.1, Req 1.2; PRD LND-PLT-001 (identity and roles), LND-PLT-004 (audit, groundwork via the activity history table).
