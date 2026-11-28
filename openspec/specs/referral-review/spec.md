# referral-review Specification

## Purpose

Lets a loan officer work a referred application to a recommendation: ask the borrower for documents, take in a (simulated) bank-statement analysis, and recommend approval, a counter-offer or a decline, with every override from the requested terms classified and justified.

## Requirements

### Requirement: Information request
A loan officer SHALL request documents on a `REFERRED` application with `POST /applications/:id/info-requests`, sending one or more of `BANK_STATEMENTS_3M`, `CERTIFICATE_OF_EMPLOYMENT` and `INCOME_TAX_RETURN`, `dueInDays` 3 or 5, and an optional message. The due date is the request date (today in Asia/Manila) plus `dueInDays`. The response is 201 with the request and the new `applicationStatus` `INFO_REQUESTED`.

#### Scenario: Officer requests bank statements for F2
- **GIVEN** Joel Reyes' application is `REFERRED` and the date is 2026-11-28
- **WHEN** `paolo.tan` requests `BANK_STATEMENTS_3M` due in 3 days
- **THEN** the response is 201 with the request's `items`, `dueDate` "2026-12-01", `status` "OPEN" and `applicationStatus` "INFO_REQUESTED"

#### Scenario: No items requested
- **WHEN** an officer posts an information request with an empty `items` list
- **THEN** the response is 400 with an error for field `items` whose message is "Pick at least one item to request."

#### Scenario: Invalid item or due period
- **WHEN** an officer posts `items` ["PASSPORT"] or `dueInDays` 4
- **THEN** the response is 400 with an error for field `items` or `dueInDays` respectively

#### Scenario: Information request outside review
- **WHEN** an officer requests information on an `APPROVED` application (for example the auto-approved F1)
- **THEN** the response is 409 `application/problem+json` naming the current status, and nothing is recorded

#### Scenario: Role not allowed to request information
- **WHEN** `rina.aquino`, `marco.bautista`, `ella.reyes` or `diane.yu` posts an information request
- **THEN** each response is 403 `application/problem+json`

#### Scenario: Review action on an unknown or malformed application id
- **WHEN** an officer posts an information request, a recommendation or a simulated upload for an application id that does not exist, or one that is not a UUID
- **THEN** the response is 404 or 400 `application/problem+json` respectively

### Requirement: Simulated borrower upload
`POST /applications/:id/info-requests/:requestId/simulated-upload` SHALL simulate the borrower uploading the requested documents on an `INFO_REQUESTED` application with an `OPEN` request. It marks the request `FULFILLED`, runs the simulated statement analysis, returns the application to `REFERRED`, and responds 200 with the request (including its analysis) and `applicationStatus`. Only loan officers may call it; it responds 404 when `SIMULATOR_CONTROLS_ENABLED` is `false`.

#### Scenario: F2 upload sets the verified income
- **GIVEN** Joel Reyes' application is `INFO_REQUESTED` with an open bank-statements request
- **WHEN** an officer posts the simulated upload
- **THEN** the response is 200, the request is `FULFILLED` with an analysis of `averageSalaryCreditCentavos` "5480000" and `simulated` true, the applicant's verified income is "5480000", and the application status is `REFERRED`

#### Scenario: Statement analysis unavailable
- **GIVEN** the statement-analysis simulator is in `OUTAGE` mode
- **WHEN** an officer posts the simulated upload
- **THEN** the request is `FULFILLED` with analysis `available` false and reason `OUTAGE`, the applicant's verified income is unchanged, the application status is `REFERRED`, and the `STATEMENT_ANALYSED` activity entry has `detail.analysis.available` false

#### Scenario: Upload for a request that is not open
- **WHEN** an officer posts the simulated upload for a request that is already `FULFILLED`, for an unknown request id, or for a request that belongs to another application
- **THEN** the response is 409, 404 and 404 `application/problem+json` respectively

#### Scenario: Role not allowed to simulate the upload
- **WHEN** `rina.aquino`, `marco.bautista`, `ella.reyes` or `diane.yu` posts a simulated upload
- **THEN** each response is 403 `application/problem+json` and the request stays `OPEN`

#### Scenario: Simulated upload disabled
- **GIVEN** `SIMULATOR_CONTROLS_ENABLED` is `false`
- **WHEN** an officer posts a simulated upload
- **THEN** the response is 404

### Requirement: Officer recommendation
A loan officer SHALL recommend on a `REFERRED` application with `POST /applications/:id/recommendation`, sending `action` `APPROVE` (requested terms), `COUNTER_OFFER` (with `amountCentavos` and `tenorMonths` within product limits) or `DECLINE` (with a `declineReason` `D01`–`D03`), and a `rationale` of at least 10 characters. The response is 201 with the recommendation and `applicationStatus` `PENDING_APPROVAL`.

#### Scenario: F2 counter-offer
- **GIVEN** Joel Reyes' verified income is ₱54,800.00 and his application is `REFERRED`
- **WHEN** `paolo.tan` recommends `COUNTER_OFFER` ₱120,000 (`"12000000"`) over 36 months with override reason `O06` and a rationale
- **THEN** the response is 201 with `monthlyRatePct` "1.6", `interestCentavos` "6912000", `totalRepayableCentavos` "18912000" and `dtiAfterLoan` "0.2054", and the application is `PENDING_APPROVAL`

#### Scenario: Counter-offer outside product limits
- **WHEN** an officer recommends a counter-offer of ₱10,000 or 48 months
- **THEN** the response is 400 with an error for field `amountCentavos` or `tenorMonths` using the product-limit messages

#### Scenario: Missing rationale or decline reason
- **WHEN** an officer recommends without a rationale, with a rationale shorter than 10 characters, or recommends `DECLINE` without a `declineReason`
- **THEN** the response is 400 with an error for field `rationale` or `declineReason`

#### Scenario: Malformed counter-offer amount
- **WHEN** an officer recommends a counter-offer with `amountCentavos` "120000.50" or the number 12000000
- **THEN** the response is 400 with an error for field `amountCentavos`

#### Scenario: Invalid reason code
- **WHEN** an officer sends `overrideReason` "O07" on a counter-offer, or `declineReason` "D09" on a decline
- **THEN** the response is 400 with an error for field `overrideReason` or `declineReason`

#### Scenario: Unscored referral cannot be recommended for approval
- **GIVEN** an application was referred unscored because the bureau was unavailable
- **WHEN** an officer recommends `APPROVE` or `COUNTER_OFFER`
- **THEN** the response is 409 `application/problem+json` explaining that the case has no credit grade, and a `DECLINE` recommendation is still accepted

#### Scenario: Recommendation outside review
- **WHEN** an officer recommends on an application that is `INFO_REQUESTED` or `PENDING_APPROVAL`
- **THEN** the response is 409 `application/problem+json` naming the current status

#### Scenario: Role not allowed to recommend
- **WHEN** `rina.aquino` or `diane.yu` posts a recommendation
- **THEN** each response is 403 `application/problem+json`

### Requirement: Recommendation affordability
Each priced recommendation SHALL record `dtiAfterLoan`: (the applicant's current obligations + total repayable ÷ tenor) ÷ income, where income is the current verified income, otherwise the declared income. It is compared exactly and recorded half-up to 4 places, and is null when income is zero or the recommendation is `DECLINE`.

#### Scenario: Affordability uses the updated verified income
- **GIVEN** Joel Reyes' declared income is ₱56,000.00 and his verified income was set to ₱54,800.00 by the statement analysis
- **WHEN** the F2 counter-offer is recorded
- **THEN** `dtiAfterLoan` is "0.2054", computed on ₱54,800.00 and not on the declared income ("0.2010")

### Requirement: Override classification
A recommendation SHALL be compared with the requested terms. Changing the amount or tenor is an override and MUST carry an override reason `O01`–`O06`. A `DECLINE` is always an `ABOVE` override, justified by its `declineReason`, and takes no `overrideReason`. A counter-offer is `ABOVE` when the amount changes by ₱50,000 or more, otherwise `BELOW`. Otherwise the level is `NONE` and no `overrideReason` is accepted.

#### Scenario: Above-threshold override
- **WHEN** the F2 counter-offer (₱200,000 requested, ₱120,000 recommended) is recorded
- **THEN** `override` is true and `overrideLevel` is "ABOVE"

#### Scenario: Below-threshold override
- **WHEN** an officer recommends ₱160,000 on a ₱200,000 request, or the requested amount over a different tenor
- **THEN** `overrideLevel` is "BELOW"

#### Scenario: Threshold boundary
- **WHEN** the recommended amount differs from the requested amount by exactly ₱50,000, and by ₱49,999.99
- **THEN** the levels are "ABOVE" and "BELOW" respectively

#### Scenario: Not an override
- **WHEN** an officer recommends `APPROVE` (the requested terms)
- **THEN** `override` is false, `overrideLevel` is "NONE", and an `overrideReason` in the request is rejected with 400

#### Scenario: Decline is an above-threshold override
- **WHEN** an officer recommends `DECLINE` with `declineReason` "D02"
- **THEN** `override` is true, `overrideLevel` is "ABOVE" and `overrideReason` is null, while sending an `overrideReason` with a decline returns 400 for field `overrideReason`

#### Scenario: Override without a reason
- **WHEN** an officer recommends a counter-offer without an `overrideReason`
- **THEN** the response is 400 with an error for field `overrideReason`

### Requirement: Review history and codes
`GET /applications/:id/review` SHALL return the application's information requests (with any analysis), recommendations and approver decisions, oldest first, to loan officers, approvers and compliance. `GET /review-codes` returns the information items, override reasons and decline reasons to every staff role.

#### Scenario: Review history for F2
- **WHEN** compliance reads the review of the F2 application after approval
- **THEN** it lists one fulfilled information request with its analysis, one recommendation and one approver decision

#### Scenario: Loan operations cannot read the review
- **WHEN** `marco.bautista` requests `GET /applications/:id/review`
- **THEN** the response is 403 `application/problem+json`

#### Scenario: Review codes
- **WHEN** any signed-in user requests `GET /review-codes`
- **THEN** the response lists `infoItems` (3), `overrideReasons` O01–O06 and `declineReasons` D01–D03, each with a code and label

### Requirement: Review activity
Each review step SHALL write a case activity entry: `INFO_REQUESTED` (officer, `REFERRED` → `INFO_REQUESTED`), `BORROWER_DOCUMENTS_UPLOADED` (simulated borrower, `INFO_REQUESTED` → `REFERRED`, with `detail.simulatedBy`), `STATEMENT_ANALYSED` (`SYSTEM`, no status change, with the result) and `RECOMMENDATION_SUBMITTED` (officer, `REFERRED` → `PENDING_APPROVAL`, with action, terms and override level).

#### Scenario: F2 review activity
- **WHEN** the F2 application has gone through the information request, simulated upload and recommendation
- **THEN** after the decision its activity lists `INFO_REQUESTED` (`REFERRED` → `INFO_REQUESTED`), `BORROWER_DOCUMENTS_UPLOADED` by "Borrower (SIMULATED)" with role `BORROWER` (`INFO_REQUESTED` → `REFERRED`), `STATEMENT_ANALYSED` by `SYSTEM` (null → null) and `RECOMMENDATION_SUBMITTED` (`REFERRED` → `PENDING_APPROVAL`), in that order
