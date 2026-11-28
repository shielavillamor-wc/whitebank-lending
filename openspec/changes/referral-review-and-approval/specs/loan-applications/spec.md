# Spec Delta

## ADDED Requirements

### Requirement: Activity detail redaction
Roles that may not read applicant data (loan operations and loan operations supervisors) SHALL receive case activity details without applicant financial figures: no verified income values, no debt-to-income ratios, and statement analyses reduced to `available`, `provider` and `simulated`. Loan officers, approvers and compliance receive the full details.

#### Scenario: Loan operations sees no applicant financials in the activity
- **GIVEN** the F2 application has a statement analysis and a recommendation
- **WHEN** `marco.bautista` or `ella.reyes` reads `GET /applications/:id/activity`
- **THEN** the `STATEMENT_ANALYSED` detail is only the request id and `analysis` `{ available, provider, simulated }`, no entry contains a verified income or `dtiAfterLoan`, and compliance still sees both

## MODIFIED Requirements

### Requirement: Duplicate application protection
The system MUST NOT allow a second open application (status `SUBMITTED`, `APPROVED`, `REFERRED`, `INFO_REQUESTED` or `PENDING_APPROVAL`) for the same applicant and product. This MUST hold under concurrent requests. A declined application does not block a new one.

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
