# credit-decisioning Specification

## Purpose

Decides each captured application automatically and explainably: knockout rules first, then a scorecard, decision bands and referral triggers. Each decision is stored as an immutable record that can be replayed to the same result, and the decision fails safe when a provider is unavailable.

## Requirements

### Requirement: Decision pipeline
The system SHALL decide each application immediately after capture with rule set `v4` and scorecard `PL-Score 3.2`, on the server's current date (Asia/Manila). It gathers the simulated bureau report, the simulated AML result, the applicant record and the pinned product configuration, then applies knockouts, the scorecard, and referral triggers and bands, in that order. The outcome `APPROVE`, `REFER` or `DECLINE` sets the status to `APPROVED`, `REFERRED` or `DECLINED`.

#### Scenario: F1 auto-approve
- **GIVEN** the current date is 2026-11-28
- **WHEN** an officer captures Maria Santos, `PL`, ₱150,000 (`"15000000"`), 24 months
- **THEN** the decision is `APPROVE`, `score` 746, `grade` "A", `pd` "1.7", no reason codes and no referral triggers
- **AND** indicative terms are `monthlyRatePct` "1.2", `interestCentavos` "4320000" and `totalRepayableCentavos` "19320000"
- **AND** the status is `APPROVED`

#### Scenario: F2 thin-file referral
- **WHEN** an officer captures Joel Reyes, `PL`, ₱200,000, 36 months
- **THEN** the decision is `REFER`, `score` 610, `grade` "C", `pd` "3.2", reason codes ["R01", "R06"], and the status is `REFERRED`

#### Scenario: Sanctions knockout declines without scoring
- **WHEN** an officer captures Ramon Cruz, `PL`, ₱50,000, 12 months
- **THEN** the decision is `DECLINE` with reason codes ["R09"], the `sanctions` rule result is `FAIL`, and `score`, `grade` and `pd` are null

#### Scenario: Debt-to-income above cap after the new loan
- **WHEN** an officer captures Nico Villareal, `PL`, ₱250,000, 24 months
- **THEN** the decision is `REFER` with `score` 715, `grade` "B" and reason codes ["R02"], and `metrics.dtiAfterLoan` is "0.4631"

#### Scenario: Declared vs verified income mismatch
- **WHEN** an officer captures Liza Navarro, `PL`, ₱200,000, 24 months
- **THEN** the decision is `REFER` with `score` 724 and reason codes ["R03"], and `metrics.incomeMismatch` is "0.3281"

#### Scenario: Amount above the auto-approval limit
- **WHEN** an officer captures Maria Santos, `PL`, ₱350,000, 24 months
- **THEN** the decision is `REFER` with `score` 746 and reason codes ["R05"]

### Requirement: Knockout rules
Knockouts SHALL run before any score and cannot be overridden by it:
- applicant age on the decision date outside 21–65
- a sanctions match from AML screening
- an existing default in the bureau report

Any knockout gives `DECLINE` with reason code `R09`, and the case is not scored.

#### Scenario: Age outside 21–65
- **WHEN** the decision engine evaluates an applicant aged 20, and another aged 66, on the decision date
- **THEN** both are declined with `R09` and the `age` rule result is `FAIL`, while ages 21 and 65 pass the age rule

#### Scenario: Existing default
- **WHEN** the bureau report shows an existing default
- **THEN** the decision is `DECLINE` with `R09` and the `existing-default` rule result is `FAIL`

### Requirement: Scorecard
For cases that are not knocked out and have bureau data, the score SHALL be 560 + 11 × min(whole customer years, 8) + bureau file (`FULL` +45, `THIN` +5, `NONE` −10) + existing debt-to-income (under 0.25 +45, under 0.35 +25, under 0.45 0, else −35) + 30 for an existing customer − 40 for a recent missed payment, clamped to 450–820. Income is the verified income when present, otherwise the declared income.

#### Scenario: Score components are deterministic
- **WHEN** the scorecard evaluates the same inputs twice
- **THEN** it returns the same score, grade and PD each time

#### Scenario: Recent missed payment
- **WHEN** a bureau report shows a recent missed payment for an otherwise approvable applicant
- **THEN** the score is 40 lower and reason code `R04` is present

#### Scenario: Score clamped
- **WHEN** the scorecard's clamp is applied to raw values 449 and 821 (values the seeded weights cannot reach, so tested on the clamp helper directly)
- **THEN** the results are 450 and 820

### Requirement: Grades and probability of default
Grades SHALL be A for 740 and above, B for 700–739, C for 600–699, D for 560–599 and E below 560. PD (%) SHALL be max(0.6, round((900 − score) ÷ 9) ÷ 10), rounded half-up and returned as a decimal string.

#### Scenario: Grade boundaries
- **WHEN** scores 740, 739, 700, 699, 600, 599, 560 and 559 are graded
- **THEN** the grades are A, B, B, C, C, D, D and E

#### Scenario: Probability of default
- **WHEN** PD is computed for scores 746, 610 and 820
- **THEN** the results are "1.7", "3.2" and "0.9", and the PD helper applied to 900 returns the floor "0.6"

### Requirement: Decision bands
A scored case below 600 SHALL be `DECLINE` with `R10`. A score from 600 to 699 SHALL add the referral trigger `R06`. A case with any referral trigger is `REFER`; otherwise it is `APPROVE`.

#### Scenario: Score below the decline threshold
- **WHEN** a non-knocked-out case scores 599
- **THEN** the decision is `DECLINE` with `R10`

#### Scenario: Band boundaries
- **WHEN** an otherwise clean case scores 600, 699 or 700
- **THEN** 600 and 699 are `REFER` with `R06`, and 700 is `APPROVE`

### Requirement: Indicative terms
Every scored decision SHALL record indicative `terms` at the grade's rate from the pinned product: `monthlyRatePct`, `interestCentavos` and `totalRepayableCentavos`, using the ADR 0002 interest rule. Unscored decisions have `terms` null.

#### Scenario: Terms on a referral and none on a knockout
- **WHEN** Joel Reyes' and Ramon Cruz's decisions are read
- **THEN** Joel's `terms.monthlyRatePct` is "1.6" with `interestCentavos` "11520000", and Ramon's `terms` is null

### Requirement: Referral triggers
A scored case SHALL be referred when any trigger applies, each adding its code: bureau file not `FULL` (`R01`); debt-to-income after the new loan above 40%, counting the indicative instalment at the grade rate (`R02`); verified income below declared by more than 15% of verified (`R03`); recent missed payment (`R04`); amount above the auto-approval limit (`R05`). Ratios are compared exactly and recorded rounded half-up to 4 places. Codes are listed in code order.

#### Scenario: Amount exactly at the auto-approval limit
- **WHEN** a clean case applies for exactly ₱300,000
- **THEN** `R05` does not apply

### Requirement: Reason codes
Every `DECLINE` and `REFER` decision SHALL carry at least one reason code from the catalogue R01–R10. `GET /reason-codes` returns each code with staff and borrower wording, and decision responses include each code with its staff wording. Borrower wording never reveals a score.

#### Scenario: Readable reason codes on a referral
- **WHEN** Joel Reyes' decision is read
- **THEN** each reason code comes with staff wording, for example `R01` "Thin or no bureau file"

#### Scenario: Reason code catalogue
- **WHEN** any signed-in user requests `GET /reason-codes`
- **THEN** the response lists R01 to R10, each with `code`, `staffText` and `borrowerText`: R01 thin or no bureau file, R02 debt-to-income above cap, R03 declared income differs from verified income, R04 recent missed payment, R05 amount above auto-approval limit, R06 score in referral band, R07 credit bureau unavailable, R08 AML screening unavailable, R09 policy knockout, R10 score below minimum

### Requirement: Immutable decision record
Each application SHALL have at most one automated decision record. It stores the outcome, score, grade, PD, `metrics`, rule results (`rule`, `result` `PASS`/`FAIL`/`WARN`, `value`), referral triggers, reason codes, indicative terms, `ruleSetVersion`, `scorecardVersion`, `decidedAt`, and every input used in `inputs`. The database MUST reject updates and deletes. `GET /applications/:id/decision` returns it to loan officers, approvers, loan operations and compliance.

#### Scenario: Decision record holds its inputs and versions
- **WHEN** the F1 decision record is read
- **THEN** `ruleResults` has one entry for each of `age`, `sanctions`, `existing-default`, `bureau-file`, `dti-after-loan`, `income-mismatch` and `auto-approval-limit`
- **AND** `metrics` holds `dtiExisting`, `dtiAfterLoan` and `incomeMismatch` (null when income is unverified) as decimal strings, and `terms` is present because the case was scored
- **AND** `inputs` holds the bureau report, the AML result, the applicant snapshot, the product snapshot, the amount, the tenor and the decision date
- **AND** it contains `ruleSetVersion` "v4", `scorecardVersion` "PL-Score 3.2", `inputs.decisionDate` "2026-11-28", `inputs.product.configVersion` "v6" and a bureau report with `simulated` true

#### Scenario: Decision record cannot be altered
- **WHEN** any process tries to update or delete a `decision_record` row
- **THEN** the database rejects the statement with an error

#### Scenario: Decision for an unknown application
- **WHEN** a loan officer requests `GET /applications/:id/decision` for an id that does not exist
- **THEN** the response is 404 `application/problem+json`

#### Scenario: Loan operations supervisor cannot read the decision record
- **WHEN** `ella.reyes` requests `GET /applications/:id/decision`
- **THEN** the response is 403 `application/problem+json`

#### Scenario: No decision yet
- **WHEN** the decision is requested for an application that is still `SUBMITTED`
- **THEN** the response is 404 `application/problem+json` with the detail "This application has not been decided yet."

### Requirement: Applicant data in decision records
Loan operations, who may not read the applicant directory, MUST receive the applicant snapshot in a decision record's `inputs` reduced to `id` and `fullName`. Loan officers, approvers and compliance receive the full snapshot.

#### Scenario: Loan operations sees no applicant financial data
- **WHEN** `marco.bautista` requests `GET /applications/:id/decision` for the F1 application
- **THEN** the response is 200 and `inputs.applicant` holds only `id` and `fullName`, while loan officers, approvers and compliance receive the full applicant snapshot

### Requirement: Unverifiable income
A verified income of zero SHALL be treated as unverifiable: the case is referred with `R03`, the `income-mismatch` rule is `WARN` with value "No verified income", and no ratio is recorded.

#### Scenario: Zero verified income
- **WHEN** the decision engine evaluates an applicant whose verified income is 0
- **THEN** reason codes include `R03`, `metrics` ratios are null, and no rule value contains "Infinity"

### Requirement: Decision replay
`GET /decision-records/:id/replay` SHALL re-run the stored inputs through the stored rule-set and scorecard versions and return the stored result, the replayed result and `matches`. It is available to loan officers, approvers and compliance.

#### Scenario: Replay reproduces the decision
- **WHEN** compliance replays the F1 and F2 decision records
- **THEN** each response has `matches` true and identical outcome, score, grade, PD, rule results and reason codes

#### Scenario: Replay is independent of today's data
- **GIVEN** a decision record exists
- **WHEN** the applicant's stored attributes or the simulator mode change and the record is replayed
- **THEN** `matches` is still true

#### Scenario: Loan operations cannot replay
- **WHEN** `marco.bautista` requests a replay
- **THEN** the response is 403 `application/problem+json`

### Requirement: Fail-safe on provider failure
When the credit bureau or AML screening is unavailable (outage or timeout), the system MUST NOT decline except on a knockout found in the data that is available. The case is `REFER` with `R07` (bureau) and/or `R08` (AML) plus any other triggers. When the bureau is unavailable the case is unscored. When only AML is unavailable the case is scored, and a score below 600 adds `R10` but still refers. A rule that needs the missing data is recorded as `WARN` with value "Not checked".

#### Scenario: Bureau outage routes to manual review
- **GIVEN** the credit bureau simulator is in `OUTAGE` mode
- **WHEN** an officer captures Maria Santos, ₱150,000, 24 months
- **THEN** the decision is `REFER` with reason codes ["R07"], `score` null, and `inputs.bureau` records `available` false with reason `OUTAGE`

#### Scenario: Bureau timeout routes to manual review
- **GIVEN** the credit bureau simulator is in `TIMEOUT` mode
- **WHEN** an officer captures Maria Santos
- **THEN** the response arrives within the provider deadline plus margin, and the decision is `REFER` with `R07` and `inputs.bureau.reason` `TIMEOUT`

#### Scenario: AML outage routes to manual review
- **GIVEN** the AML simulator is in `OUTAGE` mode
- **WHEN** an officer captures Maria Santos
- **THEN** the decision is `REFER` and its reason codes include `R08`

#### Scenario: AML outage with a low score still refers
- **GIVEN** AML screening is unavailable and the bureau is available
- **WHEN** the decision engine evaluates a case that scores 599
- **THEN** the decision is `REFER` with reason codes including `R08` and `R10`, and the `sanctions` rule result is `WARN` with value "Not checked"

#### Scenario: Knockout still applies during a bureau outage
- **GIVEN** the credit bureau simulator is in `OUTAGE` mode
- **WHEN** an officer captures Ramon Cruz
- **THEN** the decision is `DECLINE` with `R09`

### Requirement: Safe decision retry
`POST /applications/:id/decision` SHALL decide a `SUBMITTED` application. For an application that already has a decision it returns the existing decision with 200 and creates nothing. Concurrent attempts produce exactly one decision record. Only loan officers may call it.

#### Scenario: Retry decides a stuck application
- **GIVEN** an application is `SUBMITTED` because decisioning failed unexpectedly after capture
- **WHEN** an officer posts `/applications/:id/decision`
- **THEN** the response is 200 with a decision and the status changes from `SUBMITTED`
- **AND** the `DECISION_RECORDED` activity has actor `SYSTEM` and `detail.requestedBy` set to the officer's id

#### Scenario: Retry after a decision is a no-op
- **WHEN** an officer posts `/applications/:id/decision` for an already decided application, twice
- **THEN** both responses return the same decision record id, and only one `DECISION_RECORDED` activity exists

#### Scenario: Retry with an unknown or malformed id
- **WHEN** an officer posts `/applications/:id/decision` with an id that does not exist, or one that is not a UUID
- **THEN** the response is 404 or 400 `application/problem+json` respectively

#### Scenario: Retry that cannot be decided automatically
- **WHEN** an officer posts `/applications/:id/decision` for an application pinned to a product version that no longer exists, or one that left `SUBMITTED` without an automated decision
- **THEN** the response is 409 `application/problem+json` with a detail explaining why, and nothing is created

#### Scenario: Role not allowed to trigger a decision
- **WHEN** `rina.aquino` posts `/applications/:id/decision`
- **THEN** the response is 403 `application/problem+json`
