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
| `POST /applications` (capture and decide) | ✓ | ✗ | ✗ | ✗ | ✗ | |
| `GET /applications[?status=]`, `GET /applications/:id`, `GET /applications/:id/activity` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `GET /applications/:id/decision` | ✓ | ✓ | ✓ | ✗ | ✓ | |
| `POST /applications/:id/decision` (retry a stuck decision) | ✓ | ✗ | ✗ | ✗ | ✗ | |
| `GET /decision-records/:id/replay` | ✓ | ✓ | ✗ | ✗ | ✓ | |
| `GET /reason-codes` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `GET /simulators`, `PUT /simulators/:service` (demo only) | ✓ | ✓ | ✓ | ✓ | ✓ | |

Money is sent as integer-centavo strings (`"15000000"` = ₱150,000.00), and rates as decimal strings ([ADR 0002](docs/adr/0002-money-and-rounding.md)).

## Automated credit decision

Each captured application is decided immediately with rule set **v4** and scorecard **PL-Score 3.2** ([ADR 0004](docs/adr/0004-decision-engine.md)). The engine is a pure function in `packages/core`; every decision is stored once, cannot be changed, and can be replayed to the same result.

1. **Knockouts** run first and decline without a score (`R09`): age outside 21–65, a sanctions match, or an existing default.
2. **Scorecard:** 560 + 11 × customer years (max 8) + bureau file (FULL +45, THIN +5, NONE −10) + existing debt-to-income (<0.25 +45, <0.35 +25, <0.45 0, else −35) + 30 for an existing customer − 40 for a recent missed payment, clamped to 450–820. Grades: A ≥740, B ≥700, C ≥600, D ≥560, else E. PD (%) = max(0.6, round((900 − score) ÷ 9) ÷ 10).
3. **Bands and triggers:** below 600 declines (`R10`). Otherwise any referral trigger refers: thin or no bureau file (`R01`), debt-to-income above 40% *after* the new instalment (`R02`), declared income more than 15% above verified (`R03`), recent missed payment (`R04`), amount above the ₱300,000 auto-approval limit (`R05`), score 600–699 (`R06`). No trigger → approve.
4. **Fail-safe:** if the simulated bureau or AML screening is down or slow, the case is referred (`R07`, `R08`), never declined, unless a knockout is found in the data that did arrive.

The PRD's example scores are illustrative: the prototype's scorecard gives **746** for Maria Santos (PRD: 742) and **610** for Joel Reyes (PRD: 612). Grades and outcomes are the same.

| Code | Staff wording | Borrower wording |
|---|---|---|
| R01 | Thin or no bureau file | We could not confirm enough credit history. |
| R02 | Debt-to-income above cap | Your current repayments are high compared with your income. |
| R03 | Declared income differs from verified income | We could not verify the income you declared. |
| R04 | Recent missed payment on another loan | Your recent repayment history does not meet our requirements. |
| R05 | Amount above auto-approval limit | Your application needs a review by our credit team. |
| R06 | Score in referral band | Your application needs a review by our credit team. |
| R07 | Credit bureau unavailable: routed to manual review | Your application needs a review by our credit team. |
| R08 | AML screening unavailable: routed to manual review | Your application needs a review by our credit team. |
| R09 | Policy knockout | Your application does not meet our lending requirements. |
| R10 | Score below minimum | Your application does not meet our credit requirements. |

### Walkthrough: F1, F2 and a bureau outage

Run against a freshly seeded API (`pnpm dev`). Needs `curl` and `jq`.

```bash
API=http://localhost:4000
login() { curl -s $API/auth/login -H 'content-type: application/json' -d "{\"username\":\"$1\",\"password\":\"whitebank-demo\"}" | jq -r .accessToken; }
OFFICER=$(login paolo.tan)
id_of() { curl -s $API/applicants -H "Authorization: Bearer $OFFICER" | jq -r --arg n "$1" '.[] | select(.fullName == $n) | .id'; }
apply() {
  curl -s $API/applications -H "Authorization: Bearer $OFFICER" -H 'content-type: application/json' \
    -d "{\"applicantId\":\"$(id_of "$1")\",\"productCode\":\"PL\",\"amountCentavos\":\"$2\",\"tenorMonths\":$3,\"consent\":{\"creditCheck\":true,\"dataProcessing\":true,\"termsAccepted\":true}}" \
    | jq -c '{reference, status, score: .decision.score, grade: .decision.grade, reasons: [.decision.reasonCodes[]?.code]}'
}

# F1: Maria Santos, ₱150,000 over 24 months
apply "Maria Santos" 15000000 24
# → {"reference":"APP-1001","status":"APPROVED","score":746,"grade":"A","reasons":[]}

# F2: Joel Reyes, ₱200,000 over 36 months
apply "Joel Reyes" 20000000 36
# → {"reference":"APP-1002","status":"REFERRED","score":610,"grade":"C","reasons":["R01","R06"]}

# Failure case: take the SIMULATED credit bureau down, apply, then restore it
curl -s -X PUT $API/simulators/credit-bureau -H "Authorization: Bearer $OFFICER" -H 'content-type: application/json' -d '{"mode":"OUTAGE"}' | jq -c .
apply "Nico Villareal" 25000000 24
# → {"reference":"APP-1003","status":"REFERRED","score":null,"grade":null,"reasons":["R07"]}
curl -s -X PUT $API/simulators/credit-bureau -H "Authorization: Bearer $OFFICER" -H 'content-type: application/json' -d '{"mode":"NORMAL"}' | jq -c .

# Decision record, history and replay for F1 (compliance view)
COMPLIANCE=$(login diane.yu)
F1=$(curl -s "$API/applications?status=APPROVED" -H "Authorization: Bearer $COMPLIANCE" | jq -r '.[0].id')
curl -s $API/applications/$F1/decision -H "Authorization: Bearer $COMPLIANCE" | jq '{outcome, score, grade, pd, ruleSetVersion, scorecardVersion, terms}'
curl -s $API/applications/$F1/activity -H "Authorization: Bearer $COMPLIANCE" | jq -c '.[] | {action, actor: .actor.displayName, fromStatus, toStatus}'
RECORD=$(curl -s $API/applications/$F1/decision -H "Authorization: Bearer $COMPLIANCE" | jq -r .id)
curl -s $API/decision-records/$RECORD/replay -H "Authorization: Bearer $COMPLIANCE" | jq '{matches}'
# → {"matches": true}
```

Each applicant can have only one open application per product, so a second run returns 409. To start over, clear the applications (the history tables are append-only but allow `TRUNCATE`):

```bash
psql postgres://whitebank:whitebank@localhost:5432/whitebank_lending \
  -c "TRUNCATE decision_record, case_activity, loan_application; ALTER SEQUENCE application_reference_seq RESTART WITH 1001"
```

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
| `PROVIDER_TIMEOUT_MS` | no | `2000` | Deadline for each simulated bureau or AML call; slower calls count as `TIMEOUT` |
| `SIMULATOR_CONTROLS_ENABLED` | no | `true` | Demo-only failure toggles (`GET/PUT /simulators`). Set `false` to turn them off (404) |

## Repo layout
See [AGENTS.md](AGENTS.md). Design notes live in `docs/design/` and ADRs in `docs/adr/`.
