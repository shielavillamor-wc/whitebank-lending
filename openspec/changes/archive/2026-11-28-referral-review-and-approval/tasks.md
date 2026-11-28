# Tasks

## 1. Domain and contracts

- [x] 1.1 In `packages/core`, add `INFO_REQUESTED` and `PENDING_APPROVAL` to `ApplicationStatus` and `OPEN_APPLICATION_STATUSES`, plus the review catalogues (`INFO_ITEMS`, `OVERRIDE_REASONS` O01–O06, `CREDIT_DECLINE_REASONS` D01–D03, `INFO_REQUEST_DUE_DAYS`) and `addDays` (design D2). Verify with unit tests for the catalogue contents, the open statuses and `addDays` across a month end
- [x] 1.2 Implement `classifyOverride`, `priceTerms`, `dtiAfterLoan`, `checkAuthority` and `authorityText` (design D2). Verify with unit tests for scenarios "Above-threshold override", "Below-threshold override", "Threshold boundary", "Not an override" (classification), "Decline is an above-threshold override" (classification) and "Authority detail formats", plus F2 pricing (6,912,000 / 18,912,000), F2 `dtiAfterLoan` "0.2054" (and "0.2010" on declared income), a null `dtiAfterLoan` for zero income, and authority with a limit, a grade outside the list, a null grade and a null limit
- [x] 1.3 Add `StatementAnalysisPort`, `StatementAnalysis` and the `STATEMENT_ANALYSIS` token to `packages/contracts`. Verify that `pnpm build` passes

## 2. Schema

- [x] 2.1 Write migration `1764489600000-referral-review-and-approval` (design D5): status CHECK and open-application index swap, `applicant.statement_income_centavos`, `info_request`, `recommendation`, `approval_decision`, and the append-only triggers. Add the entities and the seed values. Verify that `migration:run`, `migration:revert` and `migration:run` succeed on a clean database, that re-seeding sets the statement incomes, and add an e2e test that `UPDATE` and `DELETE` on `recommendation` and `approval_decision` are rejected (scenario "Approver decisions cannot be altered")

## 3. Simulated statement analysis

- [x] 3.1 Implement `SimStatements`, register `statement-analysis` in `SimulatorControl` and bind the port. Verify with unit tests for scenarios "Simulated analysis for Joel Reyes" and "Statement analysis outage", and update the simulators e2e test for scenario "List simulators"; the existing e2e tests for scenarios "Switch the bureau to outage and back", "Invalid mode", "Unknown service", "Controls require sign-in" and "Controls disabled" must still pass

## 4. Referral review

Tasks 4.1–5.3 all use the locked-transaction pattern built in 4.0.

- [x] 4.0 Apply the locked-transaction pattern (design D1: `SELECT … FOR UPDATE`, checks under the lock, latest recommendation by `created_at, id`) to every review and approval transition. Verify with e2e tests for scenarios "Approval uses the latest recommendation" and "Concurrent approver decisions"
- [x] 4.1 Add `POST /applications/:id/info-requests` with the conditional status transition and `INFO_REQUESTED` activity (design D1). Verify with e2e tests for scenarios "Officer requests bank statements for F2", "No items requested", "Invalid item or due period", "Information request outside review", "Role not allowed to request information" and "Review action on an unknown or malformed application id"
- [x] 4.2 Add the simulated upload endpoint (design D4). Update `activityView` for the simulated borrower actor. Verify with e2e tests for scenarios "F2 upload sets the verified income", "Statement analysis unavailable", "Upload for a request that is not open", "Role not allowed to simulate the upload", "Simulated borrower actor" and "Simulated upload disabled" (a separate app instance with the flag off); the existing e2e tests for scenarios "Activity for an auto-decided application" and "Activity cannot be altered" must still pass
- [x] 4.3 Add `POST /applications/:id/recommendation` with pricing, override classification and field errors (design D3). Verify with e2e tests for scenarios "F2 counter-offer", "Affordability uses the updated verified income", "Counter-offer outside product limits", "Missing rationale or decline reason", "Malformed counter-offer amount", "Invalid reason code", "Override without a reason", "Not an override", "Decline is an above-threshold override", "Unscored referral cannot be recommended for approval", "Recommendation outside review" and "Role not allowed to recommend"
- [x] 4.4 Confirm duplicate protection covers the new statuses. Verify with an e2e test for scenario "Application in review still blocks", and that the existing e2e tests for scenarios "Second open application rejected", "Concurrent duplicates" and "Declined application does not block" still pass

## 5. Approval

- [x] 5.1 Add `POST /applications/:id/approval-decision` for approve, decline and return, with approved terms copied from the latest recommendation (design D6). Verify with e2e tests for scenarios "Rina approves the F2 counter-offer", "Approver declines", "Approver confirms a recommended decline", "Return to the officer", "Invalid approver input", "Unknown or malformed application id", "Decision outside pending approval" and "Role not allowed to decide"
- [x] 5.2 Enforce maker-checker, authority and the override acknowledgement inside the decision transaction. Verify with e2e tests for scenarios "Recommender cannot approve their own recommendation", "Amount above the approver's limit", "Grade outside the approver's grades", "Decline is not limited by authority", "Above-threshold override without acknowledgement" and "Below-threshold override approves without acknowledgement"
- [x] 5.3 Write the review and approval activity entries. Verify with e2e tests for scenarios "F2 review activity", "Approval activity" and "Decline and return activity"

## 6. Reads

- [x] 6.1 Add `GET /applications/:id/review` and `GET /review-codes`. Verify with e2e tests for scenarios "Review history for F2", "Loan operations cannot read the review" and "Review codes", plus 401 for both endpoints and 404/400 for unknown and malformed application ids

## 8. Code review fixes

- [x] 8.1 Redact applicant financials from activity details for loan operations; re-check the acting user's role and active flag under the lock for every review and approval action; add CHECKs tying override reasons and second approvals to their actions. Verify with e2e tests for scenarios "Loan operations sees no applicant financials in the activity" and "Approver changed while the decision waited", plus the loan operations supervisor on `GET /applications/:id/review`

## 7. Documentation

- [x] 7.1 Update the README: access matrix rows, review codes, the approval rules, and the F2 walkthrough continued through information request, simulated upload, counter-offer and approval. Verify that the walkthrough runs as written against a freshly seeded local API with the documented outcomes, and that `pnpm test` and `pnpm build` pass

## Workflow follow-up

- The booking change reads approved terms from `approval_decision` (referred cases) or the decision record's indicative terms (auto-approved cases), and adds its own open statuses to the partial unique index.
- Run `/spec-review` and `/wb-code-review` until clean, then archive and confirm that `openspec/specs/{referral-review,credit-approval}/spec.md` exist and that `loan-applications` and `simulated-services` are updated.
