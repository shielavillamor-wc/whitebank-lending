# Design

## Context

From earlier changes:
- `loan_application` with statuses up to `APPROVED`, `version`, the open-application partial unique index `loan_application_open_uq` and its status CHECK;
- `decision_record` with indicative `terms` jsonb (rate, interest, total);
- `approval_decision` with approved terms columns;
- append-only `case_activity` with `forbid_mutation()`;
- `SimulatorControl` (per-service modes), `withDeadline` (`apps/api/src/common/`), `hang` (simulators), `SIMULATOR_CONTROLS_ENABLED` and `PROVIDER_TIMEOUT_MS`;
- the locked-transaction pattern and `actingUser` re-check in `ReviewService` (`SELECT … FOR UPDATE`, checks under the lock, conditional status update as a second guard);
- `activityView` showing a null actor with role `BORROWER` as "Borrower (SIMULATED)" and redacting financial keys for loan operations.

`addOnInterest` exists in `@whitebank/core`; ADR 0002 R4 fixes the instalment rule. PRD P2 says the core owns schedules; our core is a simulator, so it computes the schedule with the shared pure function, and the lending side verifies it. The owner chose a simulated accept-and-sign step.

## Goals / Non-Goals

**Goals:**
- Run F1 and F2 end to end through the API: approved → signed → submitted → checked → disbursed, with an account and a reconciled schedule.
- Make booking and payout exactly-once across failures and retries, enforced by idempotency keys with unique constraints at both ends.
- Show the failure case on camera: `TIMEOUT_AFTER_CREATE` → `BOOKING_FAILED` → retry → the same account.

**Non-Goals:** offer expiry, separate document generation, the checker returning a booking, repayments and collections, partial or staged payouts, and UI.

## Decisions

### D1. Statuses and transitions
`ApplicationStatus` gains `DOCUMENTS_SIGNED`, `BOOKING_PENDING_CHECK`, `BOOKING_FAILED`, `BOOKED` and `DISBURSED`.

| From | Action | To | Who |
|---|---|---|---|
| `APPROVED` | simulated acceptance and e-sign | `DOCUMENTS_SIGNED` | loan officer or loan operations (demo) |
| `DOCUMENTS_SIGNED` | submit booking | `BOOKING_PENDING_CHECK` | loan operations (maker) |
| `BOOKING_PENDING_CHECK` | approve and execute | `DISBURSED`, `BOOKED` or `BOOKING_FAILED` | loan operations supervisor (checker) |
| `BOOKING_FAILED` | retry | `DISBURSED`, `BOOKED` or `BOOKING_FAILED` | loan operations or supervisor |
| `BOOKED` | retry (payout only) | `DISBURSED` or `BOOKED` | loan operations or supervisor |

- **Status after an attempt:**
  - no account → `BOOKING_FAILED`;
  - account but no payout → `BOOKED`;
  - both → `DISBURSED`.
- **Shared transaction helper:** the locked-transaction helper and `actingUser` move from `ReviewService` to a shared `apps/api/src/common/case-transactions.ts` (`CaseTransactions`), which both the review and booking services use. `actingUser(m, user, roles)` now takes a list of allowed roles (retry allows two); review calls pass one role, so their behaviour is unchanged.
- **Status 409 detail:** "Application APP-1001 is X; <action> is only possible when it is Y." It names both allowed statuses for retry.

### D2. Approved terms and the offer (pure, `packages/core/src/booking/`)
- **`approvedTerms(application, decision, latestApproval)`:**
  - if the latest approver decision is `APPROVE`, its terms with source `APPROVER_DECISION`;
  - else if the automated outcome is `APPROVE`, the requested amount and tenor plus the decision's `terms`, with source `AUTOMATED_DECISION`;
  - otherwise it throws, which can't happen for an `APPROVED` application.
- **`processingFee(amount)`:** `amount × 2 / 100`, rounded half-up to a whole peso (`PROCESSING_FEE_PCT = '2'`), computed with `decimal.js` and returned as bigint centavos.
- **`buildSchedule({ principal, interest, tenor, disbursementDate })`** returns rows `{ number, dueDate, principalCentavos, interestCentavos, totalCentavos }`:
  - `total_i = floor(T / n)` for i < n, with the last row the remainder (ADR 0002 R4);
  - `interest_i = floor(I / n)` for i < n, with the last row the remainder;
  - `principal_i = total_i − interest_i`, so the principal column sums to P exactly;
  - `dueDate_i = addMonths(disbursementDate, i)`, clamped to the month end.
- **`reconcile(schedule, principal, interest)`** returns `{ principal, interest, total, reconciled }` with exact bigint sums.
- **`addMonths(iso, n)`:** from the original day each time, never chained, so Jan 31 → Feb 28 → Mar 31.
- **`effectiveAnnualRate(netProceeds, schedule)`:**
  - bisection for m in [0, 0.2], 80 iterations, with `Decimal` precision 40, where PV(m) = Σ total_i ÷ (1 + m)^i;
  - result ((1 + m)^12 − 1) × 100, rounded half-up to 2 places;
  - F1 "31.57", F2 "39.83".
- **`instalmentCentavos` and `lastInstalmentCentavos`** come from the schedule built for the offer. The offer uses the acceptance date as the provisional start; the account's schedule is rebuilt from the actual disbursement date. Amounts are the same, only the dates move.

### D3. Ports and simulators
- **E-signature and the lock:** like the review upload, the acceptance checks the status outside the lock, calls the e-signature service outside the transaction (with `withDeadline`), then locks the application and re-checks the status before storing the offer. Two concurrent acceptances may each get an envelope from the simulator, but only the first stores an offer. The second gets 409 from the status re-check (or 23505 on `UNIQUE(application_id)`, mapped to the same 409); its unused envelope is noted in the risks.
- **`ESignaturePort.signPackage({ applicationReference, signerName, documents }) → { provider, simulated, envelopeReference, signedAt }`:**
  - `SimESign`, modes `NORMAL`/`OUTAGE`/`TIMEOUT`;
  - an unavailable result returns 503 "The e-signature service is unavailable; nothing was signed. Try again." (problem slug `service-unavailable`, added to `SLUGS`).
- **`CoreBankingPort.createLoanAccount({ idempotencyKey, applicationReference, borrowerName, principalCentavos, interestCentavos, tenorMonths, monthlyRatePct, disbursementDate }) → { provider, simulated, accountNumber, created, schedule[] }`:** money as integer strings.
  - `SimCore` stores accounts in `sim_core_account (idempotency_key UNIQUE, account_number UNIQUE, request jsonb, schedule jsonb, created_at)`, with account numbers `LN-<yyyy of disbursement>-<seq>` from `sim_core_account_seq`, which starts at 1201.
  - The same key returns the stored account with `created: false`.
  - **Modes:** `OUTAGE` throws before writing; `TIMEOUT` hangs before writing; `TIMEOUT_AFTER_CREATE` writes, then hangs.
- **`DisbursementPort.disburse({ idempotencyKey, accountNumber, amountCentavos, destinationAccount }) → { provider, simulated, payoutReference, disbursedAt, created }`:**
  - `SimPayouts`, with `sim_payout (idempotency_key UNIQUE, …)`;
  - the same key returns the stored payout.
- **`SimulatorControl`:**
  - `SIMULATED_SERVICES` gains `e-signature` (SimESign), `core-banking` (SimCore) and `disbursement` (SimPayouts);
  - allowed modes per service: `TIMEOUT_AFTER_CREATE` only for `core-banking`;
  - `PUT` validates the mode against the service and returns 400 with field `mode`.
- **Simulator tables:** the simulators' own synthetic tables (`sim_*`) stand in for the external systems' databases. The lending side never reads them, only the tests do.
- **Simulator transaction boundary:** `SimCore` and `SimPayouts` write through their own injected repositories on the default data source, each write committing on its own. They never receive the booking transaction's `EntityManager`, so a rollback on the lending side never erases an "external" account or payout. That is what makes `TIMEOUT_AFTER_CREATE` and the crash case real.

### D4. Booking execution (`BookingService.execute`, inside the locked transaction)
1. Lock the application and check the status (`BOOKING_PENDING_CHECK` for approve, `BOOKING_FAILED`/`BOOKED` for retry). Re-read the acting user (`actingUser`). For approve, check maker-checker: `booking.makerId === user.id` returns 403 "You prepared this booking; a different user must approve it." Record the checker on approve.
2. Increment `attempts`.
3. If `booking.account_number` is null:
   - call `core.createLoanAccount` with the core key and the offer's terms (disbursement date = `Clock.today()`), wrapped in `withDeadline`;
   - on failure, set `last_error` (for example "Core banking timeout after 200 ms; retry uses the same key bk-…"), set the status to `BOOKING_FAILED`, log `BOOKING_FAILED` (`SYSTEM`) and commit;
   - on success, check the returned schedule with `reconcile`; if it fails, treat it as a failure with "Core schedule does not reconcile: …";
   - otherwise insert `loan_account` and `repayment_instalment` rows, set `booking.account_number`, and log `LOAN_ACCOUNT_CREATED` (`SYSTEM`; `detail.existing` true when `created` is false).
4. If the payout is not recorded:
   - call `disbursement.disburse` with the disbursement key, the offer's net proceeds and the applicant's `disbursement_account`;
   - on failure, set `last_error`, set the status to `BOOKED` and log `DISBURSEMENT_FAILED`;
   - on success, record the payout on the booking (reference, amount, destination, provider, `simulated`, `disbursed_at`, all together), set the status to `DISBURSED` and log `FUNDS_DISBURSED`.
5. Log the actor's entry (`BOOKING_APPROVED` or `BOOKING_RETRIED`) with the status before and after this attempt. The response is 200 with the booking view and `applicationStatus`.

- **External calls inside the lock:** the calls run inside the transaction holding the row lock, so concurrent approve and retry calls are serialised. A second request waits, then sees the new status and gets 409.
- **If the process dies after the core answered but before the commit:** the whole lending transaction rolls back, but the core keeps the account and our booking keeps `account_number` null.
  - On the first attempt the status rolls back to `BOOKING_PENDING_CHECK`, so recovery is a **second approve** (not a retry), which re-sends the same key and gets the stored account with `created: false`.
  - On a later attempt the status rolls back to `BOOKING_FAILED` or `BOOKED`, and recovery is a retry.
  - Either way no duplicate is possible. A test covers the first-attempt case by writing the account at the simulator with the booking's key before the approve.
- **A schedule that does not reconcile is terminal for that key:** the core keeps returning the same schedule, so every retry fails the same way and the case stays `BOOKING_FAILED`. Fixing it needs a correction at the core, which is out of scope. The real simulator never produces one; only the test fake does.
- **Payout failure:** keeps the account rows (committed), with status `BOOKED`.
- **Exact schedule:** besides `reconcile`, the core's rows must equal `buildSchedule` for the offer's terms and the core's `disbursementDate`, row by row. Amounts are parsed with `parseCentavos`; any mismatch or malformed value is a recorded failure.
- **Store under a savepoint:** the account and instalment inserts run under `SAVEPOINT store_account`; a database error rolls back to it and is recorded as `lastError` with `BOOKING_FAILED`, so an attempt never escapes as a 500.
- **Payout destination:** `booking.destination_account` is set from the applicant at submission and is immutable (key-change trigger). Payout requests and records use it, never the live applicant row.
- **E-signature errors:** only `ProviderUnavailableError` maps to 503; any other error surfaces as a 500 so bugs are not reported as outages.
- **Effective rate range:** `effectiveAnnualRate` throws when the rate is above 20% a month or the net proceeds exceed the total repaid, instead of returning a capped value.

### D5. Submission
`POST /applications/:id/booking` (`LOAN_OPERATIONS`), in a locked transaction:
1. check the status is `DOCUMENTS_SIGNED`;
2. re-read the acting user;
3. check the applicant has a `disbursement_account` (409 "No verified disbursement account on file.");
4. insert the booking with `core_idempotency_key = 'bk-' || reference || '-' || 8 hex` and the disbursement key likewise, using `randomBytes`;
5. update the status;
6. log `BOOKING_SUBMITTED`.

A second submission sees `BOOKING_PENDING_CHECK` and gets 409 "Already submitted. Duplicate blocked.", with this exact detail for any status after `DOCUMENTS_SIGNED`. The `UNIQUE(application_id)` constraint on `booking` backs it up, and a 23505 also maps to that 409.

### D6. Schema (migration `1764576000000-booking-and-disbursement.ts`)
- **`loan_application`:** the status CHECK and `loan_application_open_uq` are swapped to add the new open statuses (`DOCUMENTS_SIGNED`, `BOOKING_PENDING_CHECK`, `BOOKING_FAILED`, `BOOKED`). `DISBURSED` is not open.
- **`applicant.disbursement_account text`:** synthetic and masked; the seed sets it.

  | Applicant | Account |
  |---|---|
  | Maria Santos | Synthetic Savings ••4410 |
  | Joel Reyes | Synthetic Savings ••7735 |
  | Ramon Cruz | Synthetic Savings ••2290 |
  | Nico Villareal | Synthetic Savings ••5518 |
  | Liza Navarro | Synthetic Savings ••6603 |

- **`loan_offer`** (append-only, `UNIQUE(application_id)`):
  - amounts (bigint, ADR 0002 R1): `amount_centavos`, `interest_centavos`, `total_repayable_centavos`, `processing_fee_centavos`, `net_proceeds_centavos`, `instalment_centavos`, `last_instalment_centavos`; plus `tenor_months int`, `monthly_rate_pct text`;
  - `effective_annual_rate_pct text`, `late_payment_penalty text`, `terms_source CHECK`, `documents text[]`;
  - signature: `signature_provider`, `signature_simulated`, `envelope_reference`, `signed_at`;
  - `accepted_by_simulation_of uuid` (staff), `created_at`;
  - CHECKs: `net_proceeds_centavos = amount_centavos − processing_fee_centavos` and `total_repayable_centavos = amount_centavos + interest_centavos`.
- **`booking`** (`UNIQUE(application_id)`; `core_idempotency_key` and `disbursement_idempotency_key` each `UNIQUE NOT NULL`):
  - `maker_id`, `checker_id`, `attempts int`, `last_error text`, `account_number`;
  - payout: `payout_reference`, `payout_amount_centavos bigint`, `payout_destination`, `payout_provider`, `payout_simulated bool`, `disbursed_at`; the payout columns are all null or all set (CHECK);
  - `submitted_at`, `checked_at`;
  - CHECK `checker_id IS NULL OR checker_id <> maker_id` backs maker-checker in the database.
  - A trigger `forbid_key_change()` rejects any `UPDATE` that changes either key or `application_id`. Other columns stay mutable.
- **`loan_account`** (append-only; `account_number` PK, `UNIQUE(application_id)`):
  - `booking_id`, `principal_centavos`, `interest_centavos`, `total_repayable_centavos` (bigint), `tenor_months`, `monthly_rate_pct text`;
  - `disbursement_date` (the value date the core used for the schedule: the date of the first core attempt that created the account; the payout's own time is `booking.disbursed_at`, which can be later after a payout retry), `first_due_date`, `maturity_date`, `provider`, `simulated`, `created_at`.
- **`repayment_instalment`** (append-only, PK `(account_number, number)`): `due_date`, `principal_centavos`, `interest_centavos`, `total_centavos` (bigint).
- **Simulator tables:** `sim_core_account`, `sim_core_account_seq` (start 1201) and `sim_payout`. These are not append-only, so the e2e reset can `TRUNCATE` them.
- **Down:** reverses all of it.

### D7. Endpoints and roles

| Endpoint | Roles |
|---|---|
| `POST /applications/:id/simulated-acceptance` | `LOAN_OFFICER`, `LOAN_OPERATIONS` (when simulator controls are on) |
| `GET /applications/:id/offer` | all roles |
| `POST /applications/:id/booking` | `LOAN_OPERATIONS` |
| `POST /applications/:id/booking/approve` | `LOAN_OPS_SUPERVISOR` |
| `POST /applications/:id/booking/retry` | `LOAN_OPERATIONS`, `LOAN_OPS_SUPERVISOR` |
| `GET /applications/:id/booking` | all roles |
| `GET /loan-accounts/:accountNumber` | all roles |

- Offer and booking data are loan terms and operational records, not applicant financial data, so every role may read them. The account view shows the borrower's name and the masked disbursement account only.
- `accountNumber` is validated with `^LN-\d{4}-\d{4,}$`; anything else returns 400.
- The acceptance, submit, approve and retry POSTs take no request body; any body is ignored.
- Responses:
  - booking submit returns 201;
  - approve and retry return 200, because they act on the existing booking;
  - the simulated acceptance returns 201, because it creates the offer.

### D8. Test strategy
- **Unit (`packages/core`):**
  - the status catalogue test (`catalogue.spec.ts`) updated for the new statuses;
  - `processingFee` rounding (₱400.50 → ₱401, ₱401.50 → ₱402);
  - `buildSchedule` for F1 and F2, including reconciliation, and a property-style loop over amounts and tenors asserting every column reconciles;
  - `addMonths` at month ends and leap years;
  - `effectiveAnnualRate` for F1 and F2;
  - `approvedTerms` for both sources.
- **Simulator unit:** idempotency by key for `SimCore` and `SimPayouts`, `TIMEOUT_AFTER_CREATE` writing before hanging, and the mode-per-service check.
- **API e2e** (pinned date 2026-11-28; the reset also truncates the new tables):
  - F1 and F2 to `DISBURSED`;
  - every 400, 403 and 409 scenario;
  - maker-checker via a test user whose role changes;
  - concurrent submits and concurrent retries;
  - `OUTAGE`, `TIMEOUT_AFTER_CREATE` and payout outage with retry;
  - the non-reconciling schedule, by overriding the `CORE_BANKING` provider with a fake whose schedule is off by one centavo;
  - append-only and key-change triggers.

## Risks / Trade-offs

- **External calls inside a DB transaction hold the row lock for up to `PROVIDER_TIMEOUT_MS`.** That's acceptable for one simulated instance and buys strict serialisation. A real core should use an outbox or job with the same keys.
- **Concurrent acceptances can leave an unused simulated envelope.** Harmless in the simulator; a real e-signature adapter should take a per-application lock before calling out.
- **Connection pool under load:** a booking transaction holds one pool connection while the simulator's write needs another. With pool-size concurrent booking actions the simulators can wait for a connection, `withDeadline` fires, and spurious timeouts are recorded (`BOOKING_FAILED`/`BOOKED`). Exactly-once still holds through the keys; only availability degrades. A real adapter (or simulators on their own small pool) removes this.
- **The fee is a constant**, not product configuration. That's recorded; the product table has no fee column yet.
- **The offer's instalment amounts are computed at acceptance; the account schedule is computed at disbursement.** Amounts can't differ (same terms), only dates.
- **`DISBURSED` is not an open status**, so the borrower may apply again immediately. A real bank would apply exposure limits, which are out of scope.
- **The simulator tables live in the same database** for convenience. The lending code only touches them through the ports.

## Migration Plan

Run migration `1764576000000-booking-and-disbursement`, then re-run the seed to set `disbursement_account`. Roll back with `migration:revert`. Reverting the status CHECK fails if rows use the new statuses, which is intended.

## Open Questions

- The dev environment is still pending. It doesn't affect this change.
