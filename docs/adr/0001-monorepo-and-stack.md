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
