# loan-applications Specification

## Purpose

Lets loan officers capture personal loan applications for seeded applicants, keeps each application consistent and pinned to its product version, and records every state change in an append-only case activity history.

## Requirements

### Requirement: Application capture
A loan officer SHALL create an application with `POST /applications`, sending `applicantId`, `productCode`, `amountCentavos` (integer string), `tenorMonths` and `consent` (`creditCheck`, `dataProcessing`, `termsAccepted`). The system MUST assign a unique `APP-nnnn` reference, pin the product config version, store the consents with terms version `v3.2`, capture time and channel `BACKOFFICE`, decide it automatically, and return 201 with the application view.

#### Scenario: Officer captures the F1 application
- **GIVEN** `paolo.tan` (loan officer) is signed in
- **WHEN** he posts Maria Santos, product `PL`, `amountCentavos` "15000000", `tenorMonths` 24, all consents true
- **THEN** the response is 201 with a `reference` matching `APP-\d{4}`, `productConfigVersion` "v6", `amountCentavos` "15000000", `tenorMonths` 24, a non-null `decision` and `status` "APPROVED"

#### Scenario: Consent is recorded
- **WHEN** an application is captured
- **THEN** `GET /applications/:id` returns `consent` with `creditCheck`, `dataProcessing` and `termsAccepted` true, `termsVersion` "v3.2", `channel` "BACKOFFICE" and a `capturedAt` timestamp

#### Scenario: Role not allowed to capture
- **WHEN** `rina.aquino` (approver), `marco.bautista` (loan operations), `ella.reyes` (loan operations supervisor) or `diane.yu` (compliance) posts a valid application
- **THEN** each response is 403 `application/problem+json` and no application is created

#### Scenario: Unauthenticated capture
- **WHEN** a request without a token posts an application
- **THEN** the response is 401 `application/problem+json`

### Requirement: Captured work is never lost
If the decision step fails unexpectedly after capture, the system SHALL keep the application as `SUBMITTED` with `decision` null and still return 201, so it can be decided later through the retry endpoint.

#### Scenario: Decision failure after capture keeps the application
- **GIVEN** the decision step fails with an unexpected error
- **WHEN** an officer captures a valid application
- **THEN** the response is 201 with `status` "SUBMITTED" and `decision` null, and the application and its `APPLICATION_SUBMITTED` activity are stored

### Requirement: Application validation
The system MUST reject an application whose amount or tenor is outside the product limits, whose fields are missing or malformed, whose consents are not all true, or whose applicant or product does not exist. The response is 400 `application/problem+json` with an `errors` entry for each invalid field and a readable message. No application is created.

#### Scenario: Amount below the product minimum
- **WHEN** an officer posts `amountCentavos` "1999999" for product `PL`
- **THEN** the response is 400 with an error for field `amountCentavos` whose message is "Amount must be between ₱20,000.00 and ₱500,000.00."

#### Scenario: Amount above the product maximum
- **WHEN** an officer posts `amountCentavos` "50000001" for product `PL`
- **THEN** the response is 400 with an error for field `amountCentavos`

#### Scenario: Tenor outside the product range
- **WHEN** an officer posts `tenorMonths` 5 or 37 for product `PL`
- **THEN** the response is 400 with an error for field `tenorMonths` whose message is "Tenor must be 6 to 36 months."

#### Scenario: Incomplete application
- **WHEN** an officer posts a body without `applicantId` and without `tenorMonths`
- **THEN** the response is 400 with errors for fields `applicantId` and `tenorMonths`

#### Scenario: Malformed amount
- **WHEN** an officer posts `amountCentavos` "150000.50", the number 15000000, or "abc"
- **THEN** the response is 400 with an error for field `amountCentavos`

#### Scenario: Consent missing
- **WHEN** an officer posts `consent.creditCheck` false
- **THEN** the response is 400 with an error for field `consent.creditCheck`

#### Scenario: Unknown applicant or product
- **WHEN** an officer posts an `applicantId` that does not exist, or `productCode` "XX"
- **THEN** the response is 400 with an error for field `applicantId` or `productCode` respectively

### Requirement: Duplicate application protection
The system MUST NOT allow a second open application (status `SUBMITTED`, `APPROVED`, `REFERRED`, `INFO_REQUESTED`, `PENDING_APPROVAL`, `DOCUMENTS_SIGNED`, `BOOKING_PENDING_CHECK`, `BOOKING_FAILED` or `BOOKED`) for the same applicant and product. This MUST hold under concurrent requests. A declined or disbursed application does not block a new one.

#### Scenario: Second open application rejected
- **GIVEN** Maria Santos has an open `PL` application `APP-nnnn`
- **WHEN** an officer posts another `PL` application for Maria Santos
- **THEN** the response is 409 `application/problem+json` with the detail "Maria Santos already has an open Personal Loan application (APP-nnnn)." and no application is created

#### Scenario: Concurrent duplicates
- **WHEN** two identical applications for the same applicant and product are posted at the same time
- **THEN** exactly one is created (201) and the other gets 409

#### Scenario: Declined application does not block
- **GIVEN** Ramon Cruz's `PL` application was declined
- **WHEN** an officer posts a new `PL` application for Ramon Cruz
- **THEN** the application is created

#### Scenario: Application in review still blocks
- **GIVEN** Joel Reyes' `PL` application is `INFO_REQUESTED` or `PENDING_APPROVAL`
- **WHEN** an officer posts another `PL` application for Joel Reyes
- **THEN** the response is 409 and no application is created

#### Scenario: Booking in progress still blocks
- **GIVEN** Maria Santos' `PL` application is `DOCUMENTS_SIGNED`, `BOOKING_PENDING_CHECK`, `BOOKING_FAILED` or `BOOKED`
- **WHEN** an officer posts another `PL` application for Maria Santos
- **THEN** the response is 409 and no application is created

#### Scenario: Disbursed application does not block
- **GIVEN** Maria Santos' `PL` application is `DISBURSED`
- **WHEN** an officer posts a new `PL` application for Maria Santos
- **THEN** the application is created

### Requirement: Application persistence and reads
Application data and status SHALL stay the same across reads. `GET /applications` (optionally filtered by `status`) and `GET /applications/:id` are available to every staff role and return the application view, with money as integer strings and no government ID.

#### Scenario: Application view fields
- **WHEN** any staff user reads an application
- **THEN** it has `id`, `reference`, `applicant` (`id`, `fullName`), `productCode`, `productConfigVersion`, `amountCentavos`, `tenorMonths`, `status`, `consent`, `createdBy` (`id`, `displayName`), `createdAt` and `decision`
- **AND** `decision` is null or a summary with `id`, `outcome`, `score`, `grade`, `reasonCodes` (each `code` and `staffText`) and `decidedAt`

#### Scenario: Re-reading returns the same application
- **GIVEN** an application was captured
- **WHEN** it is read twice with `GET /applications/:id`
- **THEN** both responses are identical and match the values returned at capture

#### Scenario: Filter by status
- **GIVEN** an approved and a referred application exist
- **WHEN** an approver requests `GET /applications?status=REFERRED`
- **THEN** only referred applications are returned

#### Scenario: Invalid status filter
- **WHEN** a user requests `GET /applications?status=BOGUS`
- **THEN** the response is 400 with an error for field `status`

#### Scenario: Loan operations can read applications
- **WHEN** `marco.bautista` requests `GET /applications/:id`
- **THEN** the response is 200 and contains no government ID field

#### Scenario: Unknown or malformed application id
- **WHEN** a user requests an application id that does not exist, or one that is not a UUID
- **THEN** the response is 404 or 400 `application/problem+json` respectively

### Requirement: Case activity history
Every state change of an application SHALL write a case activity entry with `actor` (staff id and display name; `SYSTEM` for automated steps with `actorRole` `SYSTEM`; or "Borrower (SIMULATED)" with `actorRole` `BORROWER` for simulated borrower steps), `actorRole`, `action`, `fromStatus`, `toStatus`, `detail` and `createdAt`. `GET /applications/:id/activity` returns the entries oldest first to every staff role. Entries MUST be append-only: the database rejects updates and deletes.

#### Scenario: Activity for an auto-decided application
- **WHEN** the F1 application is captured and auto-approved
- **THEN** its activity lists `APPLICATION_SUBMITTED` by Paolo Tan (`LOAN_OFFICER`, to `SUBMITTED`) followed by `DECISION_RECORDED` by `SYSTEM` (from `SUBMITTED` to `APPROVED`, with outcome, score, grade, reason codes and rule-set version in `detail`)

#### Scenario: Activity cannot be altered
- **WHEN** any process tries to update or delete a `case_activity` row
- **THEN** the database rejects the statement with an error

#### Scenario: Simulated borrower actor
- **WHEN** the activity of an application with a simulated upload is read
- **THEN** the upload entry has `actor` `{ id: null, displayName: "Borrower (SIMULATED)" }`, `actorRole` "BORROWER" and `detail.simulated` true

### Requirement: Activity detail redaction
Roles that may not read applicant data (loan operations and loan operations supervisors) SHALL receive case activity details without applicant financial figures: no verified income values, no debt-to-income ratios, and statement analyses reduced to `available`, `provider` and `simulated`. Loan officers, approvers and compliance receive the full details.

#### Scenario: Loan operations sees no applicant financials in the activity
- **GIVEN** the F2 application has a statement analysis and a recommendation
- **WHEN** `marco.bautista` or `ella.reyes` reads `GET /applications/:id/activity`
- **THEN** the `STATEMENT_ANALYSED` detail is only the request id and `analysis` `{ available, provider, simulated }`, no entry contains a verified income or `dtiAfterLoan`, and compliance still sees both
