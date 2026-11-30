# WhiteBank Lending MVP

A staff web app for one personal loan, covering application, automated credit decision, referral review, approval and booking. Built for the AI'm Ready Product Engineer Challenge.

> **Simulated services:** the credit bureau, KYC/AML, core banking, e-signature and disbursement are simulations inside this repo. No real providers, money, or personal data are involved. All data is synthetic.

## For reviewers

### Hosted demo (nothing to install)

Open **https://whitebank-lending.onrender.com** and sign in with any [demo account](#demo-sign-in), for example `paolo.tan`, password `whitebank-demo`. To see the main flows, follow the [demo script](#demo-script-video).

- **First visit:** it runs on Render's free plan, which sleeps after 15 minutes without traffic, so the first page can take about a minute to load.
- **Shared data:** everyone using the demo sees the same cases, and the simulator switches are global. If a case for the applicant you want is still open, capture another applicant or finish that case first (each applicant can hold one open application). If a simulator was left in a failure mode, set it back to NORMAL on the Simulators page.
- **Same build:** it runs the same Docker image as the stack below, over HTTPS, with the session cookie `Secure`. All sign-ins share one limit of 30 attempts a minute.

### Run it yourself (private, fresh data)

The only prerequisite is **Docker** (Docker Desktop or an equivalent).

```bash
docker compose up --build
```

Then open **http://localhost:3000** and sign in with any [demo account](#demo-sign-in), for example `paolo.tan`, password `whitebank-demo`. To see the main flows, follow the [demo script](#demo-script-video).

**Submission documents:** [Product and Technical Design Notes](docs/design/design-notes.md) · [AI-Assisted Development and Verification Evidence](docs/design/ai-evidence.md)

- **What starts:**
  - PostgreSQL 16;
  - the API on 4000 (it applies the migrations and seeds the demo data first);
  - the staff UI on 3000.
  All three listen on `127.0.0.1` only.
- **First build:** a few minutes, because it downloads the npm packages and fonts. Later starts take seconds.
- **Reset to fresh data:** `docker compose down -v`, then `docker compose up --build` again. The demo flows assume fresh data, since each applicant can have only one open application.
- **Port 5432 already in use** (a local Postgres): `POSTGRES_PORT=5433 docker compose up --build`. Ports 3000 and 4000 must be free.
- **Sessions:**
  - the API generates a random signing secret at each start, so restarting the stack signs everyone out (set `JWT_SECRET` to keep sessions);
  - all sign-ins come through the UI container, so everyone using one stack shares the sign-in limit of 10 attempts a minute.
- **Cookie:** the stack serves plain `http://localhost`, so it sets `COOKIE_SECURE=false`. Anywhere behind HTTPS, leave it unset so the session cookie stays `Secure`.
- **Developers:** `pnpm db:up` starts only the database and uses the same `pgdata` volume. That's harmless, because the seed is idempotent.

### Hosting on Render (owner)

`render.yaml` is a Render blueprint: in the Render dashboard, **New → Blueprint**, then pick this repository. It creates a free Postgres 16 database and one free web service in Singapore, built from the root `Dockerfile`. `scripts/render-start.sh` runs the migrations and the seed, starts the API inside the container, then the UI on Render's port; only the UI is public. Render generates `JWT_SECRET`. Auto-deploy is off, so the submitted version only changes on a manual deploy.

- **Reset the hosted data:** in a `psql` session on the database's external connection string, run `TRUNCATE loan_application, sim_core_account, sim_payout CASCADE; ALTER SEQUENCE application_reference_seq RESTART WITH 1001; ALTER SEQUENCE sim_core_account_seq RESTART WITH 1201;`, then restart the web service, which also resets the simulator modes. Staff users, applicants and the product are kept.
- **Free-plan limits:** the web service sleeps after 15 minutes idle; the free database expires 30 days after creation.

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
pnpm dev                           # api :4000, backoffice :3000 → open http://localhost:3000
```

Using a local Postgres instead of Docker:
```bash
psql -d postgres -c "create role whitebank login password 'whitebank' createdb"
createdb -O whitebank whitebank_lending && createdb -O whitebank whitebank_lending_test
```

### Tests
```bash
pnpm test        # unit tests (core, API, backoffice) + API e2e tests (needs Postgres)
pnpm build && pnpm test:ui    # browser tests of the staff UI (Playwright)
```
- **API e2e tests** run against `TEST_DATABASE_URL`. Each run drops, migrates and seeds that database, and pins "today" to 2026-11-28.
- **UI browser tests** (`pnpm test:ui`) drive the real backoffice and API through F1, F2 and the core failure-and-retry case.
  - They run on their **own** database, `whitebank_lending_e2e` (`E2E_DATABASE_URL`). It is created if missing, then dropped and re-seeded on every run. The setup refuses any database whose name doesn't end in `_e2e`, so it can't touch your dev data.
  - They start the API on 4100 and the backoffice on 3100, from the **built** apps, so run `pnpm build` first.
  - The `whitebank` role needs `CREATEDB` (the local setup below grants it), or create the database yourself with `createdb -O whitebank whitebank_lending_e2e`.
  - **Browser:** `pnpm --filter @whitebank/backoffice exec playwright install chromium` downloads Chromium. To use an installed Google Chrome instead, run `PLAYWRIGHT_CHANNEL=chrome pnpm test:ui`.
  - They use the real clock, so they assert facts that don't depend on the date. The exact scores are pinned in the API tests.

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
| `GET /simulators` (demo only) | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `PUT /simulators/:service` (demo only) | ✓ | ✓ | ✓ | ✓ | ✗ | |
| `POST /applications/:id/info-requests` | ✓ | ✗ | ✗ | ✗ | ✗ | |
| `POST /applications/:id/info-requests/:requestId/simulated-upload` (demo only) | ✓ | ✗ | ✗ | ✗ | ✗ | |
| `POST /applications/:id/recommendation` | ✓ | ✗ | ✗ | ✗ | ✗ | |
| `POST /applications/:id/approval-decision` | ✗ | ✓ | ✗ | ✗ | ✗ | |
| `GET /applications/:id/review` | ✓ | ✓ | ✗ | ✗ | ✓ | |
| `GET /review-codes` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `POST /applications/:id/simulated-acceptance` (demo only) | ✓ | ✗ | ✓ | ✗ | ✗ | |
| `GET /applications/:id/offer` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `POST /applications/:id/booking` | ✗ | ✗ | ✓ | ✗ | ✗ | |
| `POST /applications/:id/booking/approve` | ✗ | ✗ | ✗ | ✓ | ✗ | |
| `POST /applications/:id/booking/retry` | ✗ | ✗ | ✓ | ✓ | ✗ | |
| `GET /applications/:id/booking`, `GET /loan-accounts/:accountNumber` | ✓ | ✓ | ✓ | ✓ | ✓ | |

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

## Referral review and approval

A referred application (status `REFERRED`) is worked by a loan officer and decided by an approver. Every rule below is enforced in the API.

| From | Action | To | Who |
|---|---|---|---|
| `REFERRED` | Request information (`POST /applications/:id/info-requests`) | `INFO_REQUESTED` | Loan officer |
| `INFO_REQUESTED` | Simulated borrower upload and statement analysis (demo only) | `REFERRED` | Loan officer |
| `REFERRED` | Recommend: approve, counter-offer or decline (`POST /applications/:id/recommendation`) | `PENDING_APPROVAL` | Loan officer |
| `PENDING_APPROVAL` | Approve, decline or return (`POST /applications/:id/approval-decision`) | `APPROVED`, `DECLINED` or `REFERRED` | Approver |

- **Overrides** are measured against the requested terms. A counter-offer or tenor change needs an override reason (O01–O06). A decline, or an amount change of ₱50,000 or more, is **above threshold**.
- **Second approval:** approving an above-threshold override requires `overrideAcknowledged: true`.
- **Maker-checker:** the approver must be a different user from the officer who recommended.
- **Authority:** the amount must be within the approver's limit and the automated grade among their approvable grades. Rina Aquino: ₱1,000,000.00, grades A–C. Otherwise the API returns 403.
- **Pricing:** recommendations are priced at the automated decision's grade. A referral that was never scored (for example during a bureau outage) has no grade, so it can only be recommended for decline.
- **Concurrency:** each action locks the application, so two decisions can't both succeed and an approval always takes the latest recommendation.

`GET /review-codes` lists the codes:

| Kind | Codes |
|---|---|
| Information items | `BANK_STATEMENTS_3M` Bank statements, last 3 months · `CERTIFICATE_OF_EMPLOYMENT` Certificate of employment · `INCOME_TAX_RETURN` Latest income tax return |
| Override reasons | O01 Verified income supports a higher amount · O02 Strong deposit relationship with the bank · O03 Additional documents reduce risk · O04 Collateral or guarantor offered · O05 Policy exception approved by credit policy · O06 Risk higher than score suggests |
| Decline reasons (officer and approver) | D01 Insufficient verified income · D02 Debt-to-income above policy · D03 Unable to verify information |

### Walkthrough: F2 referral to approval

Continue in the same shell after the walkthrough above, so `API`, `login` and `OFFICER` are still set and Joel Reyes' F2 application is `REFERRED`.

```bash
RINA=$(login rina.aquino)
post() { curl -s "$API$1" -H "Authorization: Bearer $2" -H 'content-type: application/json' -d "$3"; }
F2=$(curl -s "$API/applications?status=REFERRED" -H "Authorization: Bearer $OFFICER" | jq -r '.[] | select(.applicant.fullName == "Joel Reyes") | .id')

# 1. Paolo asks Joel for 3 months of bank statements (due date = today + 3 days)
post /applications/$F2/info-requests "$OFFICER" '{"items":["BANK_STATEMENTS_3M"],"dueInDays":3}' | jq -c '{status, dueDate, applicationStatus}'
# → {"status":"OPEN","dueDate":"2026-12-02","applicationStatus":"INFO_REQUESTED"}   (run on 2026-11-29)

# 2. SIMULATED: Joel uploads them; the statement analysis verifies ₱54,800 a month
REQ=$(curl -s $API/applications/$F2/review -H "Authorization: Bearer $OFFICER" | jq -r '.infoRequests[-1].id')
post /applications/$F2/info-requests/$REQ/simulated-upload "$OFFICER" '{}' | jq -c '{status, salary: .analysis.averageSalaryCreditCentavos, applicationStatus}'
# → {"status":"FULFILLED","salary":"5480000","applicationStatus":"REFERRED"}

# 3. Paolo counter-offers ₱120,000 over 36 months (override reason O06)
post /applications/$F2/recommendation "$OFFICER" '{"action":"COUNTER_OFFER","amountCentavos":"12000000","tenorMonths":36,"overrideReason":"O06","rationale":"Thin file; a lower amount keeps repayments affordable."}' \
  | jq -c '{interestCentavos, totalRepayableCentavos, dtiAfterLoan, overrideLevel, applicationStatus}'
# → {"interestCentavos":"6912000","totalRepayableCentavos":"18912000","dtiAfterLoan":"0.2054","overrideLevel":"ABOVE","applicationStatus":"PENDING_APPROVAL"}

# 4. Paolo cannot approve (wrong role); Rina must confirm the second approval
post /applications/$F2/approval-decision "$OFFICER" '{"action":"APPROVE"}' | jq -c '{status, detail}'
# → {"status":403,"detail":"Your role (LOAN_OFFICER) is not permitted to perform this action."}
post /applications/$F2/approval-decision "$RINA" '{"action":"APPROVE"}' | jq -c '{status, field: .errors[0].field}'
# → {"status":400,"field":"overrideAcknowledged"}

# 5. Rina approves as the second approver
post /applications/$F2/approval-decision "$RINA" '{"action":"APPROVE","overrideAcknowledged":true}' | jq -c '{applicationStatus, secondApprovalOfOverride, approvedTerms}'
# → {"applicationStatus":"APPROVED","secondApprovalOfOverride":true,"approvedTerms":{"amountCentavos":"12000000","tenorMonths":36,"monthlyRatePct":"1.6","interestCentavos":"6912000","totalRepayableCentavos":"18912000"}}

# History
curl -s $API/applications/$F2/activity -H "Authorization: Bearer $OFFICER" | jq -c '.[] | {action, actor: .actor.displayName, fromStatus, toStatus}'
```

## Offer, booking and disbursement

An `APPROVED` application is turned into a loan in four steps. The API enforces every rule.

| From | Action | To | Who |
|---|---|---|---|
| `APPROVED` | Borrower accepts the offer and e-signs the loan agreement, disclosure statement and promissory note (SIMULATED, `POST /applications/:id/simulated-acceptance`) | `DOCUMENTS_SIGNED` | Loan officer or loan operations (demo) |
| `DOCUMENTS_SIGNED` | Submit the booking (`POST /applications/:id/booking`) | `BOOKING_PENDING_CHECK` | Loan operations (maker) |
| `BOOKING_PENDING_CHECK` | Check and book (`POST /applications/:id/booking/approve`): the core creates the account and schedule, then the payout sends the net proceeds | `DISBURSED`, or `BOOKED` / `BOOKING_FAILED` on failure | Loan operations supervisor (checker, a different user from the maker) |
| `BOOKING_FAILED` or `BOOKED` | Retry (`POST /applications/:id/booking/retry`), resuming where it stopped | `DISBURSED` | Loan operations or supervisor |

**Money rules** ([ADR 0002](docs/adr/0002-money-and-rounding.md)):
- **Approved terms:** the approver's terms for a referred case, or the automated decision's indicative terms for an auto-approved case.
- **Processing fee:** 2% of the amount, rounded half-up to the whole peso (R5). The borrower receives the **net proceeds**: amount − fee.
- **Schedule** (R4):
  - instalment = floor(total ÷ tenor), and the last instalment takes the remainder;
  - each row's interest = floor(interest ÷ tenor), with the remainder in the last row;
  - principal = instalment − interest.
  - The first due date is one month after disbursement, on the same day of the month or the month's last day.
  - The schedule is built by the (simulated) core. The API refuses to store it unless every column sums exactly to the loan.
- **Effective interest rate:** the monthly rate at which the instalments' present value equals the net proceeds, annualised: ((1 + m)^12 − 1) × 100.

**Exactly-once booking:**
- **Keys:** each booking gets two idempotency keys, `bk-…` for the core account and `db-…` for the payout. Both are unique in the database and can never change.
- **Retries:** a retry reuses them. The core returns the account it already created for a key, and the payout service never pays a key twice.
- **Concurrency:** every booking action locks the application, so concurrent approvals or retries can't both run.

| | F1 (₱150,000 / 24 months) | F2 (₱120,000 / 36 months) |
|---|---|---|
| Fee / net proceeds | ₱3,000.00 / ₱147,000.00 | ₱2,400.00 / ₱117,600.00 |
| Instalments | 24 × ₱8,050.00 | 35 × ₱5,253.33, last ₱5,253.45 |
| Effective interest rate | 31.57% a year | 39.83% a year |

**Failure modes** (via `PUT /simulators/:service`):
- `core-banking` `OUTAGE` or `TIMEOUT` leaves the case `BOOKING_FAILED`.
- `core-banking` `TIMEOUT_AFTER_CREATE`: the core creates the account but its answer never arrives. The case is `BOOKING_FAILED`, and the retry gets the **same** account back.
- `disbursement` `OUTAGE` leaves the case `BOOKED` (the account exists, the payout is pending).
- `e-signature` `OUTAGE` makes the acceptance return 503, and nothing is signed.

### Walkthrough: booking F1, and F2 through a lost core answer

Continue in the same shell after the walkthroughs above, so F1 (APP-1001) and F2 (APP-1002) are both `APPROVED`. Dates below are for a run on 2026-11-29.

```bash
MARCO=$(login marco.bautista); ELLA=$(login ella.reyes)
F1=$(curl -s "$API/applications?status=APPROVED" -H "Authorization: Bearer $MARCO" | jq -r '.[] | select(.applicant.fullName == "Maria Santos") | .id')

# F1: Maria accepts and e-signs (SIMULATED); Marco submits; Ella checks and the loan is booked and paid out
post /applications/$F1/simulated-acceptance "$MARCO" '{}' | jq -c '{applicationStatus, netProceedsCentavos, instalmentCentavos, effectiveAnnualRatePct, signedBy: .signature.provider}'
# → {"applicationStatus":"DOCUMENTS_SIGNED","netProceedsCentavos":"14700000","instalmentCentavos":"805000","effectiveAnnualRatePct":"31.57","signedBy":"SimESign"}
post /applications/$F1/booking "$MARCO" '{}' | jq -c '{applicationStatus, attempts}'
# → {"applicationStatus":"BOOKING_PENDING_CHECK","attempts":0}
post /applications/$F1/booking/approve "$MARCO" '{}' | jq -c '{status, detail}'
# → {"status":403,"detail":"Your role (LOAN_OPERATIONS) is not permitted to perform this action."}
ACCOUNT=$(post /applications/$F1/booking/approve "$ELLA" '{}' | tee /dev/stderr | jq -r .accountNumber)
# → {... "applicationStatus":"DISBURSED", "accountNumber":"LN-2026-1201", "payout":{"amountCentavos":"14700000","destination":"Synthetic Savings ••4410","provider":"SimPayouts","simulated":true, ...}}
curl -s $API/loan-accounts/$ACCOUNT -H "Authorization: Bearer $MARCO" | jq -c '{accountNumber, reconciled, totals, first: .instalments[0], last: .instalments[-1]}'
# → {"accountNumber":"LN-2026-1201","reconciled":true,"totals":{"principalCentavos":"15000000","interestCentavos":"4320000","totalCentavos":"19320000"},
#    "first":{"number":1,"dueDate":"2026-12-29",...,"totalCentavos":"805000"},"last":{"number":24,"dueDate":"2028-11-29",...,"totalCentavos":"805000"}}

# F2: the core creates the account but its answer is lost; the retry gets the same account back
F2=$(curl -s "$API/applications?status=APPROVED" -H "Authorization: Bearer $MARCO" | jq -r '.[] | select(.applicant.fullName == "Joel Reyes") | .id')
post /applications/$F2/simulated-acceptance "$MARCO" '{}' > /dev/null
post /applications/$F2/booking "$MARCO" '{}' > /dev/null
curl -s -X PUT $API/simulators/core-banking -H "Authorization: Bearer $MARCO" -H 'content-type: application/json' -d '{"mode":"TIMEOUT_AFTER_CREATE"}' | jq -c '{service, mode}'
post /applications/$F2/booking/approve "$ELLA" '{}' | jq -c '{applicationStatus, attempts, accountNumber}'
# → {"applicationStatus":"BOOKING_FAILED","attempts":1,"accountNumber":null}
curl -s -X PUT $API/simulators/core-banking -H "Authorization: Bearer $MARCO" -H 'content-type: application/json' -d '{"mode":"NORMAL"}' | jq -c '{service, mode}'
post /applications/$F2/booking/retry "$MARCO" '{}' | jq -c '{applicationStatus, attempts, accountNumber, payout: .payout.amountCentavos}'
# → {"applicationStatus":"DISBURSED","attempts":2,"accountNumber":"LN-2026-1202","payout":"11760000"}
curl -s $API/applications/$F2/activity -H "Authorization: Bearer $MARCO" | jq -c '.[-6:][] | {action, actor: .actor.displayName, fromStatus, toStatus}'
```

### Starting over

Each applicant can have only one open application per product, so a second run returns 409. To start over, clear the applications and the simulators' stores (the history tables are append-only but allow `TRUNCATE`), then re-run the seed to restore applicant incomes changed by the statement analysis:

```bash
psql postgres://whitebank:whitebank@localhost:5432/whitebank_lending -c "TRUNCATE repayment_instalment, loan_account, booking, loan_offer, \
  approval_decision, recommendation, info_request, decision_record, case_activity, loan_application, sim_core_account, sim_payout; \
  ALTER SEQUENCE application_reference_seq RESTART WITH 1001; ALTER SEQUENCE sim_core_account_seq RESTART WITH 1201"
pnpm --filter @whitebank/api seed
```

## Staff UI (backoffice)

Open http://localhost:3000 and sign in with a demo account (password `whitebank-demo`).

| Screen | What it shows |
|---|---|
| **Work queue** | The cases waiting on your role: officer referrals and info requests, approvals, ready-to-sign and booking work, checks. Compliance sees everything, read-only. |
| **Applications** | Every case with a status filter. |
| **New application** (officer) | Capture with product limits and the three consents. The automated decision runs on submit. |
| **Case** | Header and stage bar, outcome banner, **decision record** (score, grade, PD, rules, reason codes, versions, SIMULATED inputs, **Replay**), referral review, offer and disclosure, booking (keys, attempts, last error, payout), **activity history**, and a **next action** panel with only the actions your role can take in this status. |
| **Loan account** | The schedule, the totals, and a **Reconciled** badge from the API. |
| **Simulators** | Demo failure toggles for the six SIMULATED services. Compliance sees them read-only. |

**How it's built:**
- **Calls:** the browser never calls the API. Pages read through the Next.js server, and every change is a Server Action that forwards the session token, kept in an **httpOnly cookie**.
- **Errors:** API refusals (RFC 9457) are shown exactly as returned.
- **Permissions:** the UI hides actions a role can't take, but the API is the control.
- **Confirmation:** every consequential action (recommend, approve, decline or return, the simulated e-signature, submit, approve and retry booking, retry decision) opens a dialog that states its effect with the figures involved; only **Confirm** sends it, and Cancel or Escape sends nothing. Field errors show first, so nothing invalid is ever confirmed. Request information, the simulated upload, capture and the simulator toggles run directly.
- **Money:** amounts are entered and shown in pesos using the shared bigint helpers; there is no floating point anywhere.
- **Layout:** responsive, with the sidebar becoming a menu below 860 px.

### Demo script (video)

Each consequential action below opens a confirmation dialog: read it out, then press **Confirm**.

1. **F1, auto-approve.**
   1. Sign in as `paolo.tan` and open **New application**: Maria Santos, ₱150,000, 24 months, all consents. The case opens **APPROVED**, grade A.
   2. Open the **decision record** and press **Replay decision** ("Replay matches the stored decision").
2. **F2, referral.**
   1. Paolo captures Joel Reyes, ₱200,000, 36 months. It is **REFERRED** with R01 and R06.
   2. **Request information** (bank statements), then **Simulate borrower upload**. Verified income becomes ₱54,800.00.
   3. **Recommend** a counter-offer of ₱120,000 over 36 months, reason O06, with a rationale.
   4. Sign in as `rina.aquino`. The case shows **Override above threshold**. Tick **I am the required second approval** and **Approve**.
3. **Booking.**
   1. As `marco.bautista`, **Simulate offer acceptance and e-signature**, then **Submit booking for checker** on F1.
   2. As `ella.reyes`, **Approve booking**. The dialog states "pays ₱147,000.00 to Synthetic Savings ••4410 (SIMULATED)"; press **Confirm**. The case is **DISBURSED**: ₱147,000.00 paid to Synthetic Savings ••4410 (SIMULATED).
   3. Open the **loan account**: 24 × ₱8,050.00, totals ₱193,200.00, **Reconciled**.
4. **Failure case.**
   1. On **Simulators**, set `core-banking` to `TIMEOUT_AFTER_CREATE`. Accept, submit and approve F2's booking. It ends **BOOKING_FAILED** at attempt 1, with the last error shown.
   2. Set the core back to `NORMAL`. As Marco, press **Retry booking**. The case is **DISBURSED** at attempt 2 with the **same core key**, and there is no duplicate account.
5. **History.** Show the case's **activity history**: every step with who, role, before and after status, and the SIMULATED borrower steps.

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
| `TRUST_PROXY` | no | unset | API: Express `trust proxy`. Set it **only** to the backoffice hop (for example `loopback`), so the sign-in limit counts per client IP from `X-Forwarded-For` |
| `API_URL` | no | `http://localhost:4000` | Backoffice (server-only): where the backoffice server reaches the API |
| `TRUSTED_PROXY_HOPS` | no | `0` | Backoffice: how many reverse proxies in front of it append the real client address. With `0`, nothing is forwarded and staff share one sign-in limit. Per-person limits need a proxy that sets `X-Forwarded-For`, plus this set to match. A browser-supplied header is never trusted |
| `COOKIE_SECURE` | no | unset: on in production | Backoffice: the session cookie's `Secure` flag. Only exactly `false` turns it off (the Docker stack, on plain `http://localhost`); any other value keeps it on |
| `POSTGRES_PORT` | no | `5432` | Docker Compose only: the host port for the stack's database |
| `E2E_DATABASE_URL` | for `test:ui` | `…/whitebank_lending_e2e` | Database the UI browser tests create and reset (must end in `_e2e`) |

## Repo layout
See [AGENTS.md](AGENTS.md). Design notes live in `docs/design/` and ADRs in `docs/adr/`.
