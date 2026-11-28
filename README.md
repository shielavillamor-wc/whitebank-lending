# WhiteBank Lending MVP

A staff web app for one personal loan, covering application, automated credit decision, referral review, approval and booking. Built for the AI'm Ready Product Engineer Challenge.

> **Simulated services:** the credit bureau, KYC/AML, core banking, e-signature and disbursement are simulations inside this repo. No real providers, money, or personal data are involved. All data is synthetic.

## Stack
pnpm + Turborepo monorepo · NestJS 11 / TypeORM 0.3 / PostgreSQL (`apps/api`) · Next.js 16 / Tailwind 4 / shadcn/ui (`apps/backoffice`).

## Run locally

Prerequisites: Node 22+, Corepack, and PostgreSQL 15+ (either `pnpm db:up` with Docker, or a local install).

```bash
corepack enable
pnpm install
cp .env.example apps/api/.env      # then set JWT_SECRET: openssl rand -hex 32
pnpm db:up                         # Postgres 16 in Docker (skip if you run Postgres locally)
pnpm --filter @whitebank/api migration:run
pnpm --filter @whitebank/api seed
pnpm dev                           # api :4000, backoffice :3000
```

Using a local Postgres instead of Docker:
```bash
psql -d postgres -c "create role whitebank login password 'whitebank' createdb"
createdb -O whitebank whitebank_lending && createdb -O whitebank whitebank_lending_test
```

### Tests
```bash
pnpm test        # unit tests + API e2e tests (needs Postgres)
```
API e2e tests run against `TEST_DATABASE_URL`. Each run drops, migrates and seeds that database, and pins "today" to 2026-11-28.

## Demo sign-in

Every seeded account uses the demo password from `DEMO_PASSWORD` (default `whitebank-demo`). This shared password stands in for the WhiteBank backoffice SSO/MFA (PRD LND-PLT-001) and protects synthetic data only.

| Username | Name | Role | Notes |
|---|---|---|---|
| `paolo.tan` | Paolo Tan | `LOAN_OFFICER` | Captures applications, reviews referrals, recommends |
| `rina.aquino` | Rina Aquino | `APPROVER` | Authority ₱1,000,000; grades A–C |
| `marco.bautista` | Marco Bautista | `LOAN_OPERATIONS` | Prepares bookings (maker) |
| `ella.reyes` | Ella Reyes | `LOAN_OPS_SUPERVISOR` | Checks bookings (checker) |
| `diane.yu` | Diane Yu | `COMPLIANCE` | Read-only |

```bash
curl -s localhost:4000/auth/login -H 'content-type: application/json' \
  -d '{"username":"paolo.tan","password":"whitebank-demo"}'
```

## API access matrix

All routes deny by default ([ADR 0003](docs/adr/0003-auth-deny-by-default.md)). Errors are RFC 9457 `application/problem+json`.

| Endpoint | Officer | Approver | Loan ops | Ops supervisor | Compliance | Public |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `GET /health` | | | | | | ✓ |
| `POST /auth/login` | | | | | | ✓ |
| `GET /auth/me` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `GET /products`, `GET /products/:code` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `GET /applicants`, `GET /applicants/:id` | ✓ | ✓ | ✗ | ✗ | ✓ | |

Money is sent as integer-centavo strings (`"15000000"` = ₱150,000.00), and rates as decimal strings ([ADR 0002](docs/adr/0002-money-and-rounding.md)).

## Environment

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | none | API database |
| `TEST_DATABASE_URL` | for e2e | `…/whitebank_lending_test` | Database that e2e tests reset |
| `JWT_SECRET` | yes, 32+ chars | **none**: the API refuses to start without it | Token signing |
| `DEMO_PASSWORD` | no | `whitebank-demo` | Password for all seeded accounts |
| `API_PORT` | no | `4000` | API port |
| `CORS_ORIGIN` | no | `http://localhost:3000` | Comma-separated origins allowed to call the API |
| `LOGIN_RATE_LIMIT` | no | `10` | Sign-in attempts allowed per client IP per minute (then 429) |

## Repo layout
See [AGENTS.md](AGENTS.md). Design notes live in `docs/design/` and ADRs in `docs/adr/`.
