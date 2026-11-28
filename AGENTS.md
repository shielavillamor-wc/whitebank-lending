# AGENTS.md: rules for every agent session

## What this is
WhiteBank Lending MVP: a staff web app for one personal loan, from application through automated decision, referral review and approval to booking. Challenge deadline: **2026-12-01 12:00 noon (PH)**. Brief, PRD and prototype are reference inputs; the decisions recorded here and in `docs/adr/` are the source of truth for this repo.

## Source of truth
1. `openspec/specs/<capability>/spec.md`: current behaviour (GIVEN/WHEN/THEN).
2. `openspec/changes/<id>/`: proposed behaviour; write it before code.
3. `docs/adr/`: numbered, testable rules (R1, R2…). Code that breaks an ADR rule is a defect.

Background (reference, not binding): `docs/challenge-brief.md` (deliverables, demo flows, scoring), `docs/roadmap.md` (planned changes, open items), `docs/reference/prototype-notes.md` (prototype rules, wording and UI for later changes).

## Where code goes
| Path | Contents |
|---|---|
| `apps/api` | NestJS 11 + TypeORM + PostgreSQL. Modules, guards, migrations, seeds, simulated adapters under `src/simulators/` |
| `apps/backoffice` | Next.js 16 staff UI (Tailwind 4, shadcn/ui, react-hook-form + Zod) |
| `packages/contracts` | Port interfaces for every external system (bureau, KYC/AML, core banking, e-sign, disbursement) |
| `packages/core` | Framework-free domain code: money, roles, statuses, schedule maths |

## Working process
explore → propose (`openspec-propose`) → verify (proposal-verifier agent) → apply → spec review (`/spec-review`) → manual test → code review (`/wb-code-review`) → archive → PR → **human merges**.

## Non-negotiables
- **Backend enforcement:** roles, maker-checker and authority limits are checked in API guards/services. Hiding a button is never the control.
- **Money:** integer centavos (`bigint`) in the DB and domain; `decimal.js` for rates. No JS `number` arithmetic on money. Rounding rule lives in `docs/adr/0002-money-and-rounding.md`.
- **Decisions:** every decision writes an immutable record with inputs, rule-set version, scorecard version and outcome; it can be replayed to the same result.
- **Idempotency:** booking and disbursement take an idempotency key with a unique constraint; retries never create a second account or payout.
- **Simulated services:** live only in `apps/api/src/simulators/`, implement a port from `packages/contracts`, are labelled "SIMULATED" in UI and records, and expose failure toggles.
- **Audit:** every state change writes a case activity entry (who, role, what, when).
- **Data:** synthetic only. No real people, banks, or provider API calls (no sandboxes or trials).
- **Tests:** each rule has success, invalid-input and unauthorized-role tests.

## Commits and PRs
- Conventional commits: `feat(api): …`, `fix(backoffice): …`, `test(api): …`, `docs: …`, `chore: …`.
- PR title = conventional commit subject. Use `.github/pull_request_template.md`.
- Never merge; a human merges.

## Commands
`pnpm db:up` (Postgres in Docker) · `pnpm dev` · `pnpm test` · `pnpm build` · `pnpm --filter @whitebank/api <script>`
