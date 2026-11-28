# Tasks

## 1. Domain and contracts

- [x] 1.1 Add ADR 0004 (decision engine: pure function, versioned rule sets, immutable record, replay; rules R1–R4) with status *Proposed*. Verify that `docs/adr/0004-decision-engine.md` exists and that AGENTS.md links to the ADR folder
- [x] 1.2 In `packages/core`, add `ApplicationStatus`, `REASON_CODES` (R01–R10 with staff and borrower text, design D4) and `RULE_SETS.v4`. Verify with unit tests for the catalogue contents and the rule-set parameters
- [x] 1.3 Implement the scorecard, grade and PD (specs "Scorecard", "Grades and probability of default"). Verify with unit tests for each component, clamping at 450 and 820 and the 0.6 PD floor on the helpers directly, the grade boundaries (739/740, 699/700, 599/600, 559/560) and PD values (scenarios "Score components are deterministic", "Recent missed payment", "Score clamped", "Grade boundaries", "Probability of default")
- [x] 1.4 Implement `decide()` for the fully available path: rule results with their keys, knockouts, metrics, bands, triggers R01–R06, indicative terms and reason-code ordering (design D2, D3). Verify with unit tests for scenarios "Age outside 21–65", "Existing default", "Score below the decline threshold", "Band boundaries", "Amount exactly at the auto-approval limit", and the exact expected outputs for the five seeded cases (F1, F2, Ramon, Nico, Liza) and Maria at ₱350,000
- [x] 1.4b Add provider-unavailable handling to `decide()` (design D3 steps 3–6). Verify with unit tests for scenario "AML outage with a low score still refers", knockout over outage, bureau down, AML down and both down
- [x] 1.5 Add `serializeDecisionInput`, `parseDecisionInput` and `replay()`. Verify with unit tests that the round-trip preserves every `bigint` and string, and that replaying each seeded case's serialized input returns a result deep-equal to the original
- [x] 1.6 Add `CreditBureauPort`, `AmlScreeningPort`, the report and result types and `ProviderUnavailableError` to `packages/contracts`. Verify that `pnpm build` passes and that `packages/core` does not import `packages/contracts` runtime code

## 2. Schema

- [x] 2.1 Write migration `1764403200000-applications-and-decisions` (design D7): consent and channel columns with CHECKs, the status CHECK, the partial unique index for open applications, `application_reference_seq`, `decision_record`, `from_status`/`to_status` on `case_activity`, and the `forbid_mutation` triggers. Add the matching entities. Verify that `migration:run`, `migration:revert` and `migration:run` succeed on a clean database, and add an e2e test that `UPDATE` and `DELETE` on `case_activity` and `decision_record` are rejected (scenarios "Activity cannot be altered", "Decision record cannot be altered")

## 3. Simulated services

- [x] 3.1 Implement `SimBureau` and `SimAML` in `apps/api/src/simulators/`, the `SimulatorControl` service holding modes, and the `withDeadline` wrapper. Add `PROVIDER_TIMEOUT_MS` and `SIMULATOR_CONTROLS_ENABLED` to `validateEnv` and the README. Verify with unit tests for the report contents per applicant, `OUTAGE` throwing `ProviderUnavailableError('OUTAGE')`, and `TIMEOUT` resolving to `TIMEOUT` within the deadline. Also add `CONSENT_TERMS_VERSION` to `@whitebank/core` (scenarios "Simulated bureau report", "Simulated AML screening")
- [x] 3.2 Add `GET /simulators` and `PUT /simulators/:service`. Verify with e2e tests for scenarios "List simulators", "Switch the bureau to outage and back", "Invalid mode", "Unknown service", "Controls require sign-in" and "Controls disabled" (the last uses a separate app instance with the env flag off)

## 4. Application capture

- [x] 4.1 Implement `POST /applications`: DTO validation, product-limit validation with peso messages, applicant and product existence, consent storage, reference sequence, and the capture transaction with the `APPLICATION_SUBMITTED` activity. Verify with e2e tests for scenarios "Consent is recorded", "Amount below the product minimum", "Amount above the product maximum", "Tenor outside the product range", "Incomplete application", "Malformed amount", "Consent missing", "Unknown applicant or product", "Role not allowed to capture" and "Unauthenticated capture"
- [x] 4.2 Add duplicate protection through the partial unique index and the 409 mapping. Verify with e2e tests for scenarios "Second open application rejected", "Concurrent duplicates" and "Declined application does not block"

## 5. Decisioning in the API

- [x] 5.1 Implement the decision service: gather data in parallel with the deadline, call `decide` through the `DECISION_ENGINE` token, and run the decision transaction (record, conditional status update, `DECISION_RECORDED` activity with actor `SYSTEM`). Verify with an integration test that calls the service directly for a `SUBMITTED` F1 application and asserts the record, the status change and the activity
- [x] 5.1b Call the decision service after capture, keeping 201 with `SUBMITTED` if it throws. Verify with e2e tests for scenarios "Decision failure after capture keeps the application" (override `DECISION_ENGINE` with a throwing one), "Indicative terms" scenario "Terms on a referral and none on a knockout", and the outcome scenarios "Officer captures the F1 application", "F1 auto-approve", "F2 thin-file referral", "Sanctions knockout declines without scoring", "Debt-to-income above cap after the new loan", "Declared vs verified income mismatch" and "Amount above the auto-approval limit"
- [x] 5.2 Add failure routing through the simulators. Verify with e2e tests for scenarios "Bureau outage routes to manual review", "Bureau timeout routes to manual review", "AML outage routes to manual review", "Knockout still applies during a bureau outage" and "Simulated output is labelled in decision records"
- [x] 5.3 Add `POST /applications/:id/decision`, idempotent and safe under concurrency through the unique `application_id`. Verify with e2e tests for scenarios "Retry decides a stuck application" (row inserted as `SUBMITTED` directly), "Retry after a decision is a no-op", "Retry with an unknown or malformed id" and "Role not allowed to trigger a decision"

## 6. Reads, record and replay

- [x] 6.1 Add `GET /applications` (with the `status` filter), `GET /applications/:id` and `GET /applications/:id/activity`. Verify with e2e tests for scenarios "Re-reading returns the same application", "Filter by status", "Invalid status filter", "Loan operations can read applications", "Unknown or malformed application id", "Application view fields" and "Activity for an auto-decided application"
- [x] 6.2 Add `GET /applications/:id/decision`, `GET /reason-codes` and `GET /decision-records/:id/replay`. Verify with e2e tests for scenarios "Decision record holds its inputs and versions", "No decision yet", "Decision for an unknown application", "Loan operations supervisor cannot read the decision record", "Readable reason codes on a referral", "Reason code catalogue", "Replay reproduces the decision", "Replay is independent of today's data" (change the applicant row and the simulator mode, then replay) and "Loan operations cannot replay"

## 7. Documentation

- [x] 7.1 Update the README: endpoint/role matrix, new env vars, a curl walkthrough of F1, F2 and the bureau outage, reason code table, and the scorecard summary with the PRD score difference noted. Verify that the README walkthrough commands run as written against a freshly seeded local API and give the documented outcomes, and that `pnpm test` and `pnpm build` pass

## 8. Code review fixes

- [x] 8.1 Reduce `inputs.applicant` to id and name for loan operations; return 409 for undecidable retries; move `withDeadline` to `common/`; treat zero verified income as R03 without an "Infinity" ratio; add 401/403 checks for every new endpoint. Verify with e2e tests for scenarios "Loan operations sees no applicant financial data" and "Retry that cannot be decided automatically", and a unit test for "Zero verified income"

## Workflow follow-up

- Owner sign-off on ADR 0004.
- The next change (referral review and approval) adds statuses and must extend the open-application partial unique index.
- Run `/spec-review` and `/wb-code-review` until clean, then archive and confirm that `openspec/specs/{loan-applications,credit-decisioning,simulated-services}/spec.md` exist.
