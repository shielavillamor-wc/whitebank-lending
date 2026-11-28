# Design

## Context

`application-capture-and-decisioning` provides:
- `loan_application` with status, `version`, the open-application partial unique index `loan_application_open_uq` and the status CHECK;
- the immutable `decision_record` with `grade` and indicative terms;
- append-only `case_activity` (`forbid_mutation()` trigger);
- `SimulatorControl` with modes per service, `withDeadline` in `apps/api/src/common/`, and the `SIMULATOR_CONTROLS_ENABLED` and `PROVIDER_TIMEOUT_MS` settings;
- the global deny-by-default guards. Each request carries the `StaffUser` reloaded from the database, including `authorityLimitCentavos` and `approvableGrades`.

Seeded staff already include Rina Aquino (₱1,000,000, grades A–C). The prototype's referral flow (request info → upload → statement analysis → recommend with override → approve as second approver) is the functional reference; see `docs/reference/prototype-notes.md`. The owner chose the requested terms as the override base, and a 403 when an approval is above authority.

## Goals / Non-Goals

**Goals:**
- Run F2 end to end through the API: referral → information request → simulated upload → counter-offer recommendation → approval as second approver.
- Enforce every approval control in the API: role, status, maker-checker, authority and override acknowledgement.
- Keep the override and authority rules pure and unit-tested in `packages/core`.

**Non-Goals:**
- Booking, offers and e-signature (the next change reads the approved terms).
- Committee, L2/L3 approvers, withdrawals, assignment, queues, SLAs, due-date expiry.
- Real documents or files, a borrower channel, and UI.

## Decisions

### D1. Statuses and transitions
`ApplicationStatus` gains `INFO_REQUESTED` and `PENDING_APPROVAL`. Allowed transitions:

| From | Action | To | Who |
|---|---|---|---|
| `REFERRED` | information request | `INFO_REQUESTED` | loan officer |
| `INFO_REQUESTED` | simulated upload (+ analysis) | `REFERRED` | loan officer (demo) |
| `REFERRED` | recommendation | `PENDING_APPROVAL` | loan officer |
| `PENDING_APPROVAL` | approve | `APPROVED` | approver |
| `PENDING_APPROVAL` | decline | `DECLINED` | approver |
| `PENDING_APPROVAL` | return | `REFERRED` | approver |

Each transition runs in one transaction that serialises all actions on the application:
1. `SELECT … FROM loan_application WHERE id = :id FOR UPDATE` (404 if absent). Concurrent actions on the same application now wait for each other.
2. Inside the lock: check the status (409 "Application APP-1002 is APPROVED; …"), load the latest recommendation (`ORDER BY created_at DESC, id DESC`), the decision record, and for approvals the acting user's row (`authority_limit_centavos`, `approvable_grades`, `role`, `is_active`). All rule checks use these rows, not values read before the transaction (ADR 0003 R4).
3. Insert the domain row, update the status and bump `version` (`WHERE status = :from` kept as a second guard), insert the activity row.

A concurrent second action, such as an approve racing a return, waits on the lock, then sees the new status and gets 409.

Under the lock every action also re-reads the acting user: inactive → 401 "Your session is invalid or has expired. Sign in again."; stored role not the one the action needs → 403 with the role-guard detail. This closes the gap where a role change lands while a request waits on the lock.

### D2. Pure rules in `packages/core` (`review/`)
- `classifyOverride(requested, recommendation)` returns `{ override, level: 'NONE' | 'BELOW' | 'ABOVE' }`:
  - `DECLINE` → `ABOVE`;
  - |amount difference| ≥ 5,000,000 centavos → `ABOVE`;
  - otherwise any difference in amount or tenor → `BELOW`;
  - else `NONE`.
  - The threshold is the constant `OVERRIDE_THRESHOLD_CENTAVOS`.
- `checkAuthority(approver, amount, grade)` returns a boolean; `authorityText(approver)` builds the 403 detail:
  - not ok if `authorityLimitCentavos` is null or below the amount;
  - not ok if the grade is null or not in `approvableGrades`.
- `priceTerms(amount, tenor, rateByGrade, grade)` returns `{ monthlyRatePct, interestCentavos, totalRepayableCentavos }` via `addOnInterest` (ADR 0002).
- `dtiAfterLoan(obligations, income, total, tenor)` returns a 4-place decimal string (half-up), computed exactly like the engine, or null when income is not positive. Inputs: the applicant's current `obligations_centavos`, and income = current verified income, else declared income. It is informational, shown to the approver.
- `authorityText(limit, grades)` builds the 403 detail parts:
  - "₱1,000,000.00" for a limit, or "no approval limit" when it is null;
  - grades as "A–C" for a contiguous run, "A, C" otherwise, or "none".
- Catalogues:
  - `INFO_ITEMS`
  - `OVERRIDE_REASONS` O01–O06 (for counter-offers and tenor changes; a `DECLINE` is always `ABOVE` and is justified by its decline reason instead): Verified income supports a higher amount · Strong deposit relationship with the bank · Additional documents reduce risk · Collateral or guarantor offered · Policy exception approved by credit policy · Risk higher than score suggests
  - `CREDIT_DECLINE_REASONS` D01–D03: Insufficient verified income · Debt-to-income above policy · Unable to verify information. Used by both the officer's `DECLINE` recommendation and the approver's decline.
  - `INFO_REQUEST_DUE_DAYS = [3, 5]`
  - `addDays(isoDate, n)` for due dates.

### D3. Pricing a recommendation
- **Grade:** taken from the application's `decision_record`.
- **Rate:** from the product row's `rateByGrade`. The application stays pinned to the product version; a version mismatch returns 409, as the decision retry does.
- **Unscored decisions** (grade null) cannot be priced, so `APPROVE` and `COUNTER_OFFER` return 409 "This application has no credit grade because it was not scored; it can only be recommended for decline."
- **`APPROVE`** uses the requested amount and tenor.
- **`COUNTER_OFFER`** amount and tenor are validated against the product limits with the capture messages ("Amount must be between …", "Tenor must be 6 to 36 months.").

### D4. Simulated upload and statement analysis
- **Port:** `StatementAnalysisPort.analyse({ applicantId, fullName }) → StatementAnalysis { provider, simulated, reference, months, averageSalaryCreditCentavos (string), recurringObligationsCentavos (string), returnedItems, gamblingOrLendingApps }` in `packages/contracts`.
  - Strings keep money out of JS `number` across the port.
  - Errors use the existing `ProviderUnavailableError`.
- **Simulator:** `SimStatements` (`apps/api/src/simulators/`) reads the new synthetic column `applicant.statement_income_centavos` (falling back to `declared_income_centavos` when null) and `obligations_centavos`.
  - `statement-analysis` joins `SIMULATED_SERVICES`, with `OUTAGE`/`TIMEOUT` handled like the bureau.
- **Seed values for `statement_income_centavos`:**

  | Applicant | Value |
  |---|---|
  | Joel Reyes | 5,480,000 |
  | Maria Santos | 7,800,000 |
  | Ramon Cruz | 9,000,000 |
  | Nico Villareal | 7,000,000 |
  | Liza Navarro | 6,400,000 |

- **Upload flow** (`POST /applications/:id/info-requests/:requestId/simulated-upload`):
  1. Check `SIMULATOR_CONTROLS_ENABLED`, the application status and the request state.
  2. Call the analysis outside the transaction with `withDeadline`.
  3. In one transaction:
     - set the request to `FULFILLED` with `analysis` jsonb (the result with `available: true`, or `{ available: false, provider, simulated, reason }`);
     - on success, set `applicant.verified_income_centavos`;
     - update the status `INFO_REQUESTED` → `REFERRED`;
     - insert `BORROWER_DOCUMENTS_UPLOADED` (actor id null, role `BORROWER`, `INFO_REQUESTED` → `REFERRED`, `detail.simulated` true, `detail.simulatedBy` officer id);
     - insert `STATEMENT_ANALYSED` (actor `SYSTEM`, from and to status null; `detail` holds the analysis and the previous and new verified income).
- **Activity view:** `activityView` shows a null actor with role `BORROWER` as `{ id: null, displayName: "Borrower (SIMULATED)" }`, and with role `SYSTEM` as `SYSTEM`. This is the MODIFIED "Case activity history" requirement.
- **The decision record is untouched.** Replay keeps matching because it uses stored inputs.

### D5. Schema (migration `1764489600000-referral-review-and-approval.ts`)
- **`loan_application`:**
  - the status CHECK is replaced to add `INFO_REQUESTED` and `PENDING_APPROVAL`;
  - `loan_application_open_uq` is dropped and recreated with `WHERE status IN ('SUBMITTED','APPROVED','REFERRED','INFO_REQUESTED','PENDING_APPROVAL')`.
- **`applicant`:** `statement_income_centavos bigint NULL CHECK (>= 0)`. The seed upserts it.
- **`info_request`:** `id`, `application_id` FK, `items text[] NOT NULL CHECK (cardinality > 0)`, `message text`, `due_date date`, `status CHECK IN ('OPEN','FULFILLED')`, `requested_by` FK, `requested_at`, `fulfilled_at`, `analysis jsonb`.
  - Mutable (open → fulfilled); its history is in `case_activity`.
  - A partial unique index allows only one `OPEN` request per application.
- **`recommendation`** (append-only):
  - `id`, `application_id`, `officer_id`, `action CHECK`;
  - `amount_centavos bigint`, `tenor_months int`, `monthly_rate_pct text`, `interest_centavos bigint`, `total_repayable_centavos bigint`: all null for `DECLINE` and all set otherwise (CHECK);
  - `dti_after_loan text` (a 4-place decimal string per ADR 0002 R3, never a float; nullable), `override bool`, `override_level CHECK`, `override_reason`, `decline_reason`, `rationale`, `created_at`.
- **`approval_decision`** (append-only):
  - `id`, `application_id`, `recommendation_id` FK, `approver_id`, `action CHECK`, `decline_reason`, `note`, `override_acknowledged bool`;
  - `second_approval_of_override bool`;
  - the approved terms columns (`amount_centavos bigint`, `tenor_months int`, `monthly_rate_pct text`, `interest_centavos bigint`, `total_repayable_centavos bigint`), null unless `APPROVE`; `created_at`.
- **Append-only:** `forbid_mutation()` triggers on `recommendation` and `approval_decision`.
- **Down:** drops in reverse and restores the previous CHECK and index.

### D6. Approver decision
`POST /applications/:id/approval-decision` (`APPROVER` only). The global ValidationPipe checks the body shape first (400). Then, inside the locked transaction (D1):
1. Status is `PENDING_APPROVAL`, otherwise 409.
2. Conditional fields: `declineReason` for `DECLINE`, `note` for `RETURN` (400 field errors).
3. For `APPROVE`, using the latest recommendation and the approver row loaded under the lock:
   - a `DECLINE` recommendation returns 409 "The officer recommended a decline; confirm the decline or return the application.";
   - maker-checker: `recommendation.officerId === user.id` returns 403 "You recommended this application; a different approver must decide it.";
   - authority (`checkAuthority`, grade from the decision record) failing returns 403 "This approval is above your authority (₱1,000,000.00, grades A–C).";
   - an `ABOVE` override without `overrideAcknowledged` returns 400, with a field error on `overrideAcknowledged`.

Approved terms are copied from the latest recommendation. `secondApprovalOfOverride` is true only for an approved `ABOVE` recommendation. The fixed role-denial text of ADR 0003 R5 applies to the role guard; these action-level 403s (maker-checker, authority) carry their own details.

### D7. Endpoints and roles

| Endpoint | Roles |
|---|---|
| `POST /applications/:id/info-requests` | `LOAN_OFFICER` |
| `POST /applications/:id/info-requests/:requestId/simulated-upload` | `LOAN_OFFICER`, when `SIMULATOR_CONTROLS_ENABLED` is not `false` |
| `POST /applications/:id/recommendation` | `LOAN_OFFICER` |
| `POST /applications/:id/approval-decision` | `APPROVER` |
| `GET /applications/:id/review` | `LOAN_OFFICER`, `APPROVER`, `COMPLIANCE` (the roles allowed applicant financial data) |
| `GET /review-codes` | all roles |

- Responses:
  - the information request, recommendation and approver decision POSTs return 201 with the created record plus `applicationStatus`;
  - the simulated upload returns 200 with the updated request (including `analysis`) plus `applicationStatus`.
- The recommendation and simulated-upload POSTs check the application (404, or 400 for a malformed id) and, for the upload, that the request belongs to that application (404 otherwise).
- Money is sent as integer strings, and ratios as 4-place decimal strings.
- **Activity redaction:** `GET /applications/:id/activity` stays open to every role, but for roles outside the applicant-data roles `activityView` drops `previousVerifiedIncomeCentavos`, `verifiedIncomeCentavos` and `dtiAfterLoan`, and reduces `analysis` to `{ available, provider, simulated }`. Without this, the activity would bypass the 403 on `/review`.
- Field-level 400s use the existing `ValidationFailedException`. Conditional requirements (amount and tenor only for `COUNTER_OFFER`; `declineReason` only for `DECLINE`; `overrideReason` only for overrides) are checked in the service and reported as field errors, so the messages match the spec.

### D8. Test strategy
- **Unit (`packages/core`):**
  - `classifyOverride`, including ₱50,000.00 versus ₱49,999.99 and tenor-only changes;
  - `checkAuthority` (limit, grade, null grade, null limit);
  - `priceTerms` for F2 (6,912,000 / 18,912,000);
  - `dtiAfterLoan` for F2 ("0.2054");
  - `addDays`.
- **Simulator unit:** `SimStatements` results and its outage and timeout.
- **API e2e** (pinned date 2026-11-28; each file truncates the new tables plus applications):
  - the full F2 path;
  - every 400, 403 and 409 scenario;
  - maker-checker via a test user whose role is changed from `LOAN_OFFICER` to `APPROVER` after recommending;
  - the return-and-re-recommend case (approval takes the latest recommendation), and concurrent approve and return (one 201, one 409);
  - authority via a test approver with ₱100,000 authority;
  - the grade-D case via a directly inserted `decision_record` with grade D;
  - append-only checks on `recommendation` and `approval_decision`.
- Test users (`test.%`) are removed in `afterAll`.

## Risks / Trade-offs

- **The statement analysis overwrites `applicant.verified_income_centavos`.** That changes master data from a case action. It's acceptable because the MVP has one case per applicant, and the previous value is recorded in the activity. A multi-case system would keep verified income per case.
- **Information-request due dates are not enforced (no expiry job).** Recorded only; SLAs are out of scope.
- **Unscored referrals can only be declined.** This is the safe default given no price exists. A real bank might route them to manual pricing.
- **The `PL` maximum (₱500,000) is below Rina's ₱1,000,000 authority**, so the amount limit is only exercised with a test approver. The rule is still enforced and tested.
- **Timestamps:** `requestedAt`, `fulfilledAt` and `createdAt` are wall-clock audit times, like `decidedAt`. `dueDate` is a business date from the injected Clock, so under the pinned test date the two can differ.
- **Partial unique index:** recreating it locks `loan_application` briefly. The table is small.

## Migration Plan

Run migration `1764489600000-referral-review-and-approval` (additive except the CHECK and index swap), then re-run the seed to fill `statement_income_centavos`. Roll back with `migration:revert`, which restores the previous CHECK and index. That revert fails if rows already use the new statuses, which is intended.

## Open Questions

- The dev environment is still pending. It doesn't affect this change.
