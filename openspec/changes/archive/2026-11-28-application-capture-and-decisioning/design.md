# Design

## Context

`foundation-auth-and-seed` provides:
- the global deny-by-default guards
- the problem+json filter
- `Money` and `ageOn`, with the `Clock` interface, in `@whitebank/core`
- the seeded applicants and product `PL` v6
- the empty tables `loan_application` and `case_activity`

`packages/contracts` exports nothing yet.

The prototype's decision logic (`scoreOf`, `decide`, `gradeOf`, `pdOf`, rule set `v4`, bands 600/700, DTI cap 40%, mismatch 15%) is the functional reference. Its in-app data uses whole calendar years and JS floats; we keep the formula but compute it deterministically. Scope and behaviour are in proposal.md and `specs/`.

## Goals / Non-Goals

**Goals:**
- One pure decision function that the API and replay share, so a stored record always reproduces.
- Provider ports that the referral, booking and future real adapters reuse.
- F1, F2 and the outage case work end to end through the API for the video and the next changes.

**Non-Goals:**
- Rule editing or publishing, configurable triggers, or more than one rule-set version in use.
- Retrying provider calls. An outage refers instead, matching the brief's example and the prototype.
- KYC, fraud, the borrower channel, documents, SLA or queues.
- UI.

## Decisions

### D1. Decision engine is a pure function in `packages/core` (ADR 0004)
`decide(input: DecisionInput, ruleSet: RuleSet): DecisionResult` has no I/O and no clock. It takes the decision date in its input. The `RULE_SETS` registry maps `"v4"` to its parameters:
- ages 21–65
- DTI cap `"0.40"` and mismatch cap `"0.15"`
- bands `{ decline: 600, approve: 700 }`
- scorecard `"PL-Score 3.2"` and its weights

The API service gathers data, builds the input, calls `decide`, then persists. Replay loads `inputs` and `ruleSetVersion` from the record and calls the same function.
- *Alternative:* logic in a Nest service. Rejected because replay would have to mock the DB and providers, and the framework-free rule in ADR 0001 R2 would break.
- *Alternative:* a rules DSL or JSON rules. Rejected because the editor is out of scope and code is easier to test and review.

### D2. Exact arithmetic for ratios and money
- **Ratios:** debt-to-income (existing and after the loan) and income mismatch are `Decimal` ratios of `bigint` centavos. They are compared exactly against `Decimal` caps, and recorded with `toFixed(4, ROUND_HALF_UP)` for display only.
- **Indicative instalment** for the DTI cap: `(principal + addOnInterest(principal, gradeRate, tenor)) ÷ tenor` as a `Decimal`, unrounded, because it is only a ratio input. Indicative `terms` store the rate string, `interestCentavos` and `totalRepayableCentavos`. The instalment schedule comes with booking.
- **Score and PD:** the score is an integer. PD uses `Decimal` with half-up rounding to reproduce `Math.round` exactly, and is stored as a string.
- **Customer years:** `ageOn(customerSince, decisionDate)`. This gives whole years, unlike the prototype's year subtraction, and both give 6 for Maria.

### D3. Ordering and precedence inside `decide`
1. Rule results are computed for everything the available data allows.
2. A knockout `FAIL` → `DECLINE R09`, unscored.
3. A rule whose data is missing is `WARN` with value "Not checked": `sanctions` when AML is down, and `existing-default` and `bureau-file` when the bureau is down. When the case is unscored (knocked out or bureau down), `dti-after-loan`, `income-mismatch` and `auto-approval-limit` are also `WARN` "Not checked", and all `metrics` are null.
4. Bureau unavailable → `REFER`, unscored, `R07` (plus `R08` if AML is also down).
5. Otherwise score. Score < 600 → `R10`. Collect triggers R01–R06, and add `R08` if AML is down.
6. Outcome: if AML is down → `REFER` (never `DECLINE` on score). Else score < 600 → `DECLINE R10`; any trigger → `REFER`; otherwise `APPROVE`.

Reason codes are sorted by code. Rule keys: `age`, `sanctions`, `existing-default`, `bureau-file`, `dti-after-loan`, `income-mismatch`, `auto-approval-limit`. `metrics` = `{ dtiExisting, dtiAfterLoan, incomeMismatch }` (decimal strings; `incomeMismatch` null when unverified; all null when unscored). `terms` is recorded whenever the case is scored.

### D4. Reason codes

| Code | Staff text | Borrower text |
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

R01–R04 and R09 are the prototype's. Borrower text never reveals scores (PRD: "never internal scores").

### D5. Ports, simulators and failure modes
- **Ports** in `packages/contracts`:
  - `CreditBureauPort.getReport({ applicantId, fullName, dateOfBirth, governmentId }) → BureauReport { provider, simulated, reference, fileType, tradeLines, existingDefault, recentMissedPayment, retrievedAt }`
  - `AmlScreeningPort.screen({ fullName, dateOfBirth }) → AmlResult { provider, simulated, reference, match, list }`
  - Errors are `ProviderUnavailableError { reason: 'OUTAGE' | 'TIMEOUT' }`.
- **Simulators** in `apps/api/src/simulators/` read the applicant row:
  - bureau: `bureau_file`, `existing_default`; trade lines FULL 6, THIN 1, NONE 0
  - AML: `sanctions_flag`
- **Wiring:** a `SimulatorControl` service holds the modes in memory. Nest providers bind `CREDIT_BUREAU` and `AML_SCREENING` tokens to the simulators.
- **Deadline:** a `withDeadline(promise, PROVIDER_TIMEOUT_MS)` wrapper in the decision service converts slow calls to `TIMEOUT`. In `TIMEOUT` mode the simulator waits `PROVIDER_TIMEOUT_MS + 1000` ms, unref'd, so it never answers in time. e2e sets `PROVIDER_TIMEOUT_MS=200`.
- **Gathering:** data is fetched with `Promise.allSettled` (bureau and AML in parallel), outside any DB transaction.
- *Alternative:* store modes in the DB. Rejected because a single API instance is enough for the MVP. Recorded as a limitation.

### D5a. Constants and actors
- `CONSENT_TERMS_VERSION = 'v3.2'` lives in `@whitebank/core` (the prototype's terms version) until terms management exists.
- Automated activity uses `actor_id` NULL and `actor_role` `'SYSTEM'`, and the API shows actor `SYSTEM`. A retry through `POST /applications/:id/decision` records `detail.requestedBy` (officer id) and `detail.trigger` `'RETRY'`.
- The `decide` function is bound to a Nest provider token `DECISION_ENGINE`, so the e2e test for "Decision failure after capture keeps the application" can override it with one that throws.

### D6. Capture and decision transactions
- **Capture transaction:** validate (DTO plus product limits against the product row), then in one transaction:
  - insert `loan_application` (`SUBMITTED`, `reference = 'APP-' || nextval('application_reference_seq')` starting at 1001, consent columns)
  - insert `APPLICATION_SUBMITTED` activity
- **Decision transaction:** gather data without a transaction, run `decide`, then in one transaction:
  - insert `decision_record`
  - update status from `SUBMITTED` to the outcome (`WHERE status = 'SUBMITTED'`, bumping `version`)
  - insert `DECISION_RECORDED` activity
- **Failure paths:**
  - If the decision step throws unexpectedly, capture still returns 201 with `status` `SUBMITTED` and `decision` null. The error is logged, and `POST /applications/:id/decision` finishes it.
  - Concurrent decision attempts hit `UNIQUE(decision_record.application_id)`. The loser rolls back and returns the stored record.
- **Duplicates:** a partial unique index `loan_application (applicant_id, product_code) WHERE status IN ('SUBMITTED','APPROVED','REFERRED')` makes duplicate detection race-safe. Unique violation `23505` on that index maps to 409 with the reference of the existing open application. Later changes extend the open-status list when they add statuses.
- **Statuses** live in `@whitebank/core`: `ApplicationStatus = SUBMITTED | APPROVED | REFERRED | DECLINED`.

### D7. Schema (migration `1764403200000-applications-and-decisions.ts`, following the existing timestamp naming)
- **`loan_application` additions:** `consent_credit_check bool`, `consent_data_processing bool`, `consent_terms bool` (all `NOT NULL CHECK (... = true)`), `terms_version text`, `consent_captured_at timestamptz`, `channel text CHECK (channel IN ('BACKOFFICE'))`, `status CHECK (status IN (...))`, plus the partial unique index above. The table is empty, so no backfill is needed.
- **`application_reference_seq`:** starts at 1001.
- **`decision_record`:** `id uuid`, `application_id uuid UNIQUE FK`, `outcome CHECK`, `score int NULL`, `grade text NULL`, `pd text NULL`, `rule_set_version`, `scorecard_version`, `inputs jsonb`, `rule_results jsonb`, `referral_triggers jsonb`, `reason_codes text[]`, `terms jsonb NULL`, `decided_at timestamptz`.
- **`case_activity` additions:** `from_status text NULL`, `to_status text NULL`.
- **Append-only:** a trigger function `forbid_mutation()` raises on `BEFORE UPDATE OR DELETE` for `case_activity` and `decision_record`. `TRUNCATE` is not a row event, so e2e resets still work. Production roles would also lose `TRUNCATE`, which is noted as a deployment step.
- **JSON encoding:** `inputs` uses money as integer strings and ratios as decimal strings. `@whitebank/core` has `serializeDecisionInput` and `parseDecisionInput` so replay rebuilds `bigint`s exactly.

### D8. Endpoints and roles

| Endpoint | Roles |
|---|---|
| `POST /applications`, `POST /applications/:id/decision` | `LOAN_OFFICER` |
| `GET /applications`, `GET /applications/:id`, `GET /applications/:id/activity` | all roles |
| `GET /applications/:id/decision` | `LOAN_OFFICER`, `APPROVER`, `LOAN_OPERATIONS`, `COMPLIANCE` |
| `GET /decision-records/:id/replay` | `LOAN_OFFICER`, `APPROVER`, `COMPLIANCE` |
| `GET /reason-codes` | all roles |
| `GET /simulators`, `PUT /simulators/:service` | all roles, when `SIMULATOR_CONTROLS_ENABLED` is not `false` |

- **Applicant data in decision records:** loan operations can read decision records (booking needs the terms) but not the applicant directory, so their view of `inputs.applicant` is reduced to `id` and `fullName`. Officers, approvers and compliance get the full snapshot.
- **Undecidable retries:** an application pinned to a product version that no longer exists, or one that left `SUBMITTED` without a record, returns 409 with a readable detail instead of 500.
- **Validation:** `amountCentavos` must be a string matching `^\d+$`. Product-limit messages use `formatPeso`. Unknown `applicantId` or `productCode` → 400 field error, since they are body references, not resources in the URL.
- **New env vars:** `PROVIDER_TIMEOUT_MS` (default 2000) and `SIMULATOR_CONTROLS_ENABLED` (default `true`). Both are validated in `validateEnv` and documented in the README.

### D9. Test strategy
- **Unit (`packages/core`):** every rule, band boundary, grade and PD boundary; the clamp and the PD floor on their helpers directly (the v4 weights cannot reach them); R01–R10; precedence (knockout over outage, AML-down and bureau-down combinations); the five seeded cases' exact expected outputs; serialize/parse round-trip; replay equality.
- **API e2e (pinned Clock 2026-11-28, `PROVIDER_TIMEOUT_MS=200`):** every spec scenario. Each file truncates `loan_application`, `decision_record` and `case_activity` in `beforeAll`.
  - **Stuck application:** a test inserts a `SUBMITTED` row directly.
  - **Concurrent duplicates:** `Promise.all` of two posts.
  - **Append-only:** raw `UPDATE`/`DELETE` statements expect errors.

## Risks / Trade-offs

- [Scores differ from the PRD's illustrative 742/612] → Outcomes and grades match. The formula is the prototype's, and the difference is documented in the design notes.
- [In-memory simulator modes] → Single instance only. A restart resets them to `NORMAL`, which is a safe default.
- [Open-to-everyone simulator controls] → Demo-only, with a server-side log and an env switch. Any staff user can force referrals, but nothing can be approved or booked this way.
- [Decision after capture is not in the capture transaction] → Intended, so captured work is never lost. Recovery is idempotent through the retry endpoint.
- [Concurrent retries each call the providers before the unique constraint settles the race] → Harmless with simulators. A real bureau adapter would log extra hard inquiries, so it should take an advisory lock or claim row per application before gathering.
- [Product versions are not kept as history] → `loan_product` holds one row per code, so a product update would strand SUBMITTED applications pinned to the old version (they get 409). A version history table is needed before product edits exist.
- [`decidedAt` uses the wall clock while `decisionDate` uses the injected Clock] → Intended: `decisionDate` drives the rules and is pinned in tests; `decidedAt` is the audit timestamp. Under the pinned e2e clock the two dates can differ.
- [Partial unique index must track new statuses] → Called out in D6. The next change updates it with its statuses.

## Migration Plan

Run migration `1764403200000-applications-and-decisions` (additive; the tables are empty). Rollback with `migration:revert`, which drops the triggers, `decision_record`, the sequence, the index and the added columns.

## Open Questions

- The dev environment target is still unknown. It doesn't affect this change.
