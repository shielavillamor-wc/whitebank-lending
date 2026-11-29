# Tasks

## 1. Domain and contracts

- [x] 1.1 In `packages/core`, add the statuses `DOCUMENTS_SIGNED`, `BOOKING_PENDING_CHECK`, `BOOKING_FAILED`, `BOOKED` and `DISBURSED` (open: all but `DISBURSED`), and update the status lists in `catalogue.spec.ts`. Add `booking/` with `processingFee`, `addMonths`, `buildSchedule`, `reconcile` and `effectiveAnnualRate` (design D2, ADR 0002 R4–R5). Verify with unit tests for scenarios "Fee rounding", "F1 disclosure" and "F2 disclosure" (fee, net proceeds, instalments, EIR), "F1 schedule", "F2 schedule absorbs the remainder" and "Month-end due dates", plus a loop over amounts and tenors asserting every row and column reconciles
- [x] 1.2 Add `approvedTerms` (design D2). Verify with unit tests for scenarios "Terms of an auto-approved application" and "Terms of an approver-approved application"
- [x] 1.3 Add `ESignaturePort`, `CoreBankingPort` and `DisbursementPort` with their tokens to `packages/contracts`. Verify that `pnpm build` passes

## 2. Schema

- [x] 2.1 Write migration `1764576000000-booking-and-disbursement` (design D6): status CHECK and open-index swap, `applicant.disbursement_account`, `loan_offer`, `booking` (with the key-change trigger and the maker-checker and payout CHECKs), `loan_account`, `repayment_instalment`, the simulator tables and sequence, and the append-only triggers. Verify that `migration:run`, `migration:revert` and `migration:run` succeed on a clean database
- [x] 2.2 Add the entities, the seed values for `disbursement_account`, and the new tables in the e2e reset. Verify with e2e tests for scenarios "Offer cannot be altered" and "Loan account cannot be altered", and that re-seeding sets the disbursement accounts

## 3. Simulators

- [x] 3.1 Implement `SimCore` with idempotency by key, the account sequence and `TIMEOUT_AFTER_CREATE`, writing on its own repository (design D3). Verify with unit tests for scenarios "Simulated core is idempotent by key" and "Account created but the answer lost"
- [x] 3.2 Implement `SimESign` and `SimPayouts`, register the three services with per-service allowed modes in `SimulatorControl`, and bind the ports. Verify with unit tests for scenarios "Simulated payout is idempotent by key" and "Simulated e-signature", and e2e tests for scenarios "List simulators", "Unknown service" and "Mode not supported by the service". The existing e2e tests for scenarios "Switch the bureau to outage and back", "Invalid mode", "Controls require sign-in" and "Controls disabled" must still pass

## 4. Offer

- [x] 4.1 Move the locked-transaction helper and `actingUser` (now taking a list of roles) into a shared `CaseTransactions` service (design D1), with the review service using it. Verify that all existing review and approval e2e tests still pass
- [x] 4.2 Add `POST /applications/:id/simulated-acceptance` and `GET /applications/:id/offer` with the `OFFER_ACCEPTED_AND_SIGNED` activity (design D2, D3). Verify with e2e tests for scenarios "F1 offer accepted and signed", "Terms of an auto-approved application" and "Terms of an approver-approved application" (through the API), "F1 disclosure", "F2 disclosure", "Acceptance outside approval", "Concurrent acceptances", "E-signature unavailable", "Role not allowed to simulate acceptance", "Unknown or malformed application id", "Acceptance requires sign-in", "Offer read", "No offer yet" and "Acceptance activity"
- [x] 4.3 Verify the acceptance gate with a separate app instance with the flag off, for scenario "Simulated acceptance disabled"

## 5. Booking

- [x] 5.1 Add `POST /applications/:id/booking` (design D5). Verify with e2e tests for scenarios "Marco submits the F1 booking", "Duplicate submission blocked" (sequential and concurrent), "Booking before signature" and "Role not allowed to submit"
- [x] 5.2 Add `POST /applications/:id/booking/approve` with booking execution on the happy path (design D4). Verify with e2e tests for scenarios "Ella approves and the F1 loan is disbursed", "F1 schedule" and "F2 schedule absorbs the remainder" (through the API), "Approval after a lost first attempt reuses the account", "Check outside pending check", "Role not allowed to check" and "Maker cannot check their own booking"
- [x] 5.3 Add the failure paths of booking execution (core failure, payout failure, schedule check). Verify with e2e tests for scenarios "Core outage then retry" (first attempt), "Payout failure then retry" (first attempt) and "Schedule that does not reconcile is rejected" (override `CORE_BANKING` with a fake)
- [x] 5.4 Add `POST /applications/:id/booking/retry` (design D4). Verify with e2e tests for scenarios "Core outage then retry", "Core created the account but the answer was lost", "Payout failure then retry", "Retry outside a failed booking", "Concurrent retries", "Role not allowed to retry", "Unknown or malformed id on booking actions" and "Booking actions require sign-in" (the submit, approve and retry parts)
- [x] 5.5 Write the booking activity entries. Verify with e2e tests for scenarios "F1 booking activity" and "Failure and retry activity"
- [x] 5.6 Confirm duplicate protection with the new statuses. Verify with e2e tests for scenarios "Booking in progress still blocks" (all four statuses) and "Disbursed application does not block", and that the existing e2e tests for scenarios "Second open application rejected", "Concurrent duplicates", "Declined application does not block" and "Application in review still blocks" still pass

## 6. Reads

- [x] 6.1 Add `GET /applications/:id/booking` and `GET /loan-accounts/:accountNumber`. Verify with e2e tests for scenarios "Read the booking and the account", "Nothing booked yet", and the read parts of "Unknown or malformed id on booking actions" and "Booking actions require sign-in", plus 400 for a malformed account number

## 8. Code review fixes

- [x] 8.1 Require the core schedule to equal the ADR 0002 R4 schedule row for row; store the account under a savepoint so storage errors are recorded; pin the payout destination on the booking at submission (immutable); map only provider outages to 503; make the EIR fail outside its range. Verify with e2e tests for scenarios "Schedule that differs from the agreed terms is rejected" and "Destination fixed at submission", a storage-failure test, and unit tests for the EIR range

## 7. Documentation

- [x] 7.1 Update the README: access matrix rows, the booking and money rules (fee, schedule, EIR, idempotency), and a walkthrough taking F1 and F2 to `DISBURSED` plus the `TIMEOUT_AFTER_CREATE` failure and retry. Verify that it runs as written against a freshly seeded local API with the documented outcomes, and that `pnpm test` and `pnpm build` pass

## Workflow follow-up

- The backoffice UI change consumes these endpoints for the video.
- Run `/spec-review` and `/wb-code-review` until clean, then archive and confirm that `openspec/specs/{loan-offer,loan-booking}/spec.md` exist and that `loan-applications` and `simulated-services` are updated.
