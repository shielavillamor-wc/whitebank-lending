# ADR 0001: Monorepo and reference stack

- Status: Accepted
- Date: 2026-11-28

## Context
The challenge requires the WhiteBank participant guide's reference stack, deployed to the provided dev environment, with code on GitHub. Only a staff web app is in scope (no borrower or mobile app).

## Decision
One pnpm 9 + Turborepo monorepo: `apps/api` (NestJS 11, TypeORM 0.3, PostgreSQL), `apps/backoffice` (Next.js 16, React 19, Tailwind 4, shadcn/ui), `packages/contracts` (ports for external systems), `packages/core` (pure domain code). The guide's `web` and `admin` apps are deferred: there is no borrower UI in scope, and the few admin functions needed live in the backoffice.

## Rules
- R1: Every external system is reached only through an interface in `packages/contracts`.
- R2: `packages/core` has no framework or I/O dependencies.
- R3: Business rules, permissions and authority limits are enforced in `apps/api`; the backoffice never is the control.

## Reconsider if
The dev environment cannot host a Node API plus Postgres, or a borrower-facing app comes into scope.

## Amendment 2026-11-30: no dev environment (pending owner sign-off)
- **Status:** Proposed, for the owner to sign off at PR review (change `reviewer-docker`).
- **Context:** the organisers confirmed on 2026-11-29 that no dev environment will be provided, so the Context's "deployed to the provided dev environment" no longer holds.
- **Decision:** the working deployment is a reviewer-run stack. `docker compose up --build` at the repo root starts PostgreSQL, the API (migrated and seeded) and the backoffice, with ports bound to `127.0.0.1` only. The README's "For reviewers" section is the entry point.
- **Rules:** R1–R3 are unchanged.
- **Reconsider if:** a hosted environment becomes available; then deploy the same image there, with TLS and the session cookie's `Secure` flag on.

## Amendment 2026-12-01: hosted demo on Render (pending owner sign-off)
- **Status:** Proposed, for the owner to sign off at PR review (change `render-demo`).
- **Context:** the first amendment's "Reconsider if" applies: reviewers should be able to see the app without installing anything, and the submission form asks for a demo URL.
- **Decision:** a hosted demo runs on Render's free plan from `render.yaml`. It uses the same image, with one web service running the API and the backoffice (only the backoffice port is public), a free Render Postgres 16 in Singapore, TLS, and the session cookie `Secure`. The Docker stack stays the private, resettable option.
- **Rules:** R1–R3 are unchanged.
- **Reconsider if:** WhiteBank provides an environment, or the demo needs isolation per reviewer; then deploy the same image there, or run the Docker stack.
