# Proposal

## Why

Approved applications stop at `APPROVED`. F1 and F2 both end with a booked loan and money paid out, and the demo video must show the loan account, its schedule and the failure-and-retry case. Req 5 asks for:
- booking through a simulated core with exact money;
- a repayment schedule that reconciles to the centavo;
- idempotent booking and disbursement;
- maker-checker on booking;
- full activity history.

Req 6 asks for a failure case shown working with retry. This is the last API change before the backoffice UI.

## What Changes

- **Offer acceptance and e-signature (owner decision: simulated accept and e-sign; LND-DOC-*, LND-BKG-001):**
  - A demo-only endpoint stands in for the borrower accepting the offer and e-signing three documents: the loan agreement, the disclosure statement and the promissory note. It goes through a new SIMULATED e-signature service behind an `ESignaturePort`, with failure toggles.
  - It records an immutable **offer** with the approved terms, the processing fee, net proceeds, the instalment amounts and the effective interest rate (the Truth in Lending disclosure figures). The status becomes `DOCUMENTS_SIGNED`.
  - **Approved terms come from:** the latest approver decision for a referred case, or the automated decision's indicative terms for an auto-approved case.
- **Booking maker-checker (Req 5.3, LND-BKG-002/004):**
  - Loan operations submits the booking (`BOOKING_PENDING_CHECK`). This creates a booking record with two idempotency keys, one for the core loan account and one for the disbursement, each unique in the database.
  - A loan operations supervisor checks it; the checker must be a different user from the maker.
  - Submitting twice is blocked ("Already submitted. Duplicate blocked.").
- **Simulated core banking (Req 5.1–5.2, PRD P2):**
  - On the checker's approval, a SIMULATED core behind a `CoreBankingPort` creates the loan account (`LN-2026-nnnn`) and the repayment schedule, keyed by the idempotency key. The schedule is computed with the ADR 0002 rule in `packages/core`, so the core owns the schedule as PRD P2 requires.
  - The lending side verifies that the schedule's principal, interest and total columns sum exactly to the loan, and stores the account and its instalments.
- **Simulated disbursement (Req 5.3, LND-BKG-006):** after the account exists, a SIMULATED payout service behind a `DisbursementPort` pays the net proceeds to the borrower's synthetic savings account, keyed by the disbursement idempotency key. The status becomes `DISBURSED`.
- **Failure and retry (Req 6.1–6.2):**
  - **Core fails** (`OUTAGE`, `TIMEOUT`, or the new `TIMEOUT_AFTER_CREATE` mode, where the core creates the account but the answer never arrives): the status becomes `BOOKING_FAILED`.
  - **Payout fails:** the status becomes `BOOKED`, meaning the account exists but the payout is pending.
  - **Retry:** loan operations retries with the **same keys**. The core returns the account it already created instead of a second one, and the payout is never made twice.
  - **Shown on camera:** the `TIMEOUT_AFTER_CREATE` case.
- **Reads:**
  - `GET /applications/:id/offer` returns the offer.
  - `GET /applications/:id/booking` returns the booking, its keys, attempts and last error.
  - `GET /loan-accounts/:accountNumber` returns the account, its schedule and reconciliation totals.
  - Every transition writes case activity.
- **Duplicate protection:** `DOCUMENTS_SIGNED`, `BOOKING_PENDING_CHECK`, `BOOKING_FAILED` and `BOOKED` count as open statuses. `DISBURSED` closes the application.

## Capabilities

### New Capabilities
- `loan-offer`: approved-terms selection, disclosure figures and the simulated offer acceptance and e-signature.
- `loan-booking`: booking maker-checker, idempotent core account creation and disbursement, failure and retry, schedule reconciliation, the loan account read and booking activity.

### Modified Capabilities
- `loan-applications`: duplicate protection counts the new open statuses.
- `simulated-services`:
  - three new simulators (e-signature, core banking, disbursement), and core banking's extra `TIMEOUT_AFTER_CREATE` mode;
  - the failure-toggle scenarios update the simulator list, and use a service name that still doesn't exist for the unknown-service case.

## Impact

- **Code:**
  - `packages/core`: `buildSchedule`, `addMonths`, `processingFee`, `effectiveAnnualRate` and booking statuses, all pure and unit-tested.
  - `packages/contracts`: `ESignaturePort`, `CoreBankingPort` and `DisbursementPort`.
  - `apps/api`:
    - a booking module;
    - simulators `SimESign`, `SimCore` and `SimPayouts`, whose own synthetic tables play the external systems;
    - migration `1764576000000-booking-and-disbursement`.
- **Schema:**
  - new tables `loan_offer`, `booking`, `loan_account`, `repayment_instalment`, plus the simulator tables `sim_core_account` and `sim_payout`;
  - the status CHECK and open-application index are extended;
  - `applicant.disbursement_account` (synthetic, masked) is added and seeded.
- **Dependencies:** none new.
- **Out of scope:**
  - Offer expiry, separate document generation and signature expiry, wet-signature fallback.
  - The checker returning a booking to the maker.
  - Collateral, insurance and KYC refresh checks.
  - Repayments, collections and statements.
  - Split or staged disbursement.
  - The UI.
- **Assumptions (brief silent):**
  - **Processing fee (owner decision, ADR 0002 R5):** 2% of the amount, rounded half-up to the whole peso (prototype), held as a constant in `@whitebank/core` until fees are product configuration. The payout is the **net proceeds** (amount − fee).
  - **Late-payment penalty text:** "3% of amount due per month", copied from the prototype's disclosure statement. It is display text only; no penalty is computed.
  - **Schedule (owner decision on the row split, ADR 0002 R4 amended):** the first due date is one month after the disbursement date, on the same day of the month, clamped to the month's last day. Instalments use ADR 0002 R4. Interest is split per row in the same way, and principal is the instalment minus interest, so every column reconciles.
  - **Effective interest rate:** the monthly rate that makes the instalments' present value equal the net proceeds, found by bisection, then annualised as ((1 + m)^12 − 1) × 100 and shown to 2 places. F1 gives "31.57", F2 "39.83".
  - **Who can call what:**
    - The simulated acceptance is callable by loan officers and loan operations, and turned off with `SIMULATOR_CONTROLS_ENABLED=false`.
    - Retry is allowed for loan operations and supervisors and needs no new check, because the checker already approved.
  - **Core call inside the lock:** the core call runs while the application row is locked, so retries and checks are serialised. Idempotency keys make a crash between the core's answer and the commit safe.
  - **Schedule errors:** a schedule from the core that does not reconcile fails the booking for good (its key returns the same schedule); correcting it at the core is out of scope.
  - **Disbursed applications** close the case: the applicant may apply again.
- **Traceability:** Req 5.1, 5.2, 5.3, 5.4, 6.1, 6.2; Eng. Standards 2, 3, 5, 8, 9; PRD P2, LND-BKG-001, LND-BKG-002, LND-BKG-004, LND-BKG-006; ADR 0002 R4–R5, ADR 0003 R4.
