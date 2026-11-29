# loan-booking Specification

## Purpose

Books a signed loan into the (simulated) core banking system and pays out the net proceeds, under maker-checker, exactly once: idempotency keys make every retry safe, and the repayment schedule the core returns must reconcile to the centavo before it is stored.

## Requirements

### Requirement: Booking submission
Loan operations SHALL submit a `DOCUMENTS_SIGNED` application for booking with `POST /applications/:id/booking`. The system creates one booking record with a core idempotency key `bk-<reference>-<8 hex>` and a disbursement key `db-<reference>-<8 hex>`, both unique in the database, records the maker, and sets `BOOKING_PENDING_CHECK`. The response is 201 with the booking and `applicationStatus`.

#### Scenario: Marco submits the F1 booking
- **GIVEN** the F1 application is `DOCUMENTS_SIGNED`
- **WHEN** `marco.bautista` submits the booking
- **THEN** the response is 201 with `coreIdempotencyKey` matching `bk-APP-\d{4}-[0-9a-f]{8}`, `disbursementIdempotencyKey` matching `db-APP-\d{4}-[0-9a-f]{8}`, `attempts` 0, the maker, and `applicationStatus` "BOOKING_PENDING_CHECK"

#### Scenario: Duplicate submission blocked
- **WHEN** the booking is submitted again for the same application, or two submissions arrive at the same time
- **THEN** only one booking exists and every other submission gets 409 with the detail "Already submitted. Duplicate blocked."

#### Scenario: Booking before signature
- **WHEN** loan operations submits a booking for an `APPROVED` application with no signed offer
- **THEN** the response is 409 `application/problem+json` naming the current status

#### Scenario: Role not allowed to submit
- **WHEN** `paolo.tan`, `rina.aquino`, `ella.reyes` or `diane.yu` submits a booking
- **THEN** each response is 403 `application/problem+json`

#### Scenario: Booking actions require sign-in
- **WHEN** a request without a token submits, approves or retries a booking, or reads a booking or loan account
- **THEN** each response is 401 `application/problem+json`

#### Scenario: Unknown or malformed id on booking actions
- **WHEN** a booking is submitted, checked, retried or read for an application id that does not exist, or one that is not a UUID
- **THEN** the response is 404 or 400 `application/problem+json` respectively

### Requirement: Booking check and execution
A loan operations supervisor SHALL approve a `BOOKING_PENDING_CHECK` booking with `POST /applications/:id/booking/approve`. The approval records the checker and books immediately: the core creates the loan account, then the payout sends the net proceeds. The response is 200 with the booking and the resulting `applicationStatus`.

#### Scenario: Ella approves and the F1 loan is disbursed
- **GIVEN** Marco submitted the F1 booking
- **WHEN** `ella.reyes` approves it
- **THEN** the response is 200 with `applicationStatus` "DISBURSED", an `accountNumber` matching `LN-2026-\d{4}`, `attempts` 1, and a `payout` of `amountCentavos` "14700000" to "Synthetic Savings ••4410" with `provider` "SimPayouts" and `simulated` true

#### Scenario: Approval after a lost first attempt reuses the account
- **GIVEN** the core already holds an account for the booking's core key, as if an earlier approve had crashed after the core answered
- **WHEN** Ella approves the booking
- **THEN** the application is `DISBURSED` with that same account number, `LOAN_ACCOUNT_CREATED` has `detail.existing` true, and the core holds one account for the key

#### Scenario: Check outside pending check
- **WHEN** a supervisor approves a booking for an application that is `DOCUMENTS_SIGNED` or already `DISBURSED`
- **THEN** the response is 409 `application/problem+json` naming the current status

#### Scenario: Role not allowed to check
- **WHEN** `marco.bautista`, `paolo.tan`, `rina.aquino` or `diane.yu` approves a booking
- **THEN** each response is 403 `application/problem+json`

### Requirement: Booking maker-checker
The checking user MUST NOT be the user who submitted the booking. The check compares user ids inside the same transaction as the state change, re-reading the acting user, so it holds even if a role changes between the two steps.

#### Scenario: Maker cannot check their own booking
- **GIVEN** a test user with role `LOAN_OPERATIONS` submits a booking and is then given the `LOAN_OPS_SUPERVISOR` role
- **WHEN** that user approves the booking
- **THEN** the response is 403 with the detail "You prepared this booking; a different user must approve it." and the application stays `BOOKING_PENDING_CHECK`

### Requirement: Loan account and schedule
The core SHALL create the loan account and its repayment schedule from the offer's terms under ADR 0002 R4. The first instalment is due one month after the disbursement date, on the same day of the month or the month's last day. Before storing the account, the system MUST check that the schedule's principal, interest and total columns sum exactly to the amount, interest and total repayable.

#### Scenario: F1 schedule
- **GIVEN** the F1 loan is booked on 2026-11-28
- **WHEN** its account is read
- **THEN** it has 24 instalments of "805000" (principal "625000", interest "180000"), due from 2026-12-28 to 2028-11-28, and the totals equal "15000000", "4320000" and "19320000"

#### Scenario: F2 schedule absorbs the remainder
- **GIVEN** the F2 loan (₱120,000 / 36 months at 1.6%) is booked
- **WHEN** its account is read
- **THEN** instalments 1–35 are "525333" (principal "333333", interest "192000"), instalment 36 is "525345" (principal "333345", interest "192000"), and the totals equal "12000000", "6912000" and "18912000"

#### Scenario: Month-end due dates
- **WHEN** a schedule starts from a disbursement on 2027-01-31
- **THEN** the first three due dates are 2027-02-28, 2027-03-31 and 2027-04-30

#### Scenario: Schedule that does not reconcile is rejected
- **GIVEN** the core returns a schedule whose totals differ from the loan by one centavo
- **WHEN** the booking runs
- **THEN** no account is stored, the application is `BOOKING_FAILED`, `lastError` says the schedule does not reconcile, and a retry fails the same way

### Requirement: Exact core schedule
The schedule returned by the core SHALL equal, row for row, the ADR 0002 R4 schedule for the offer's terms and the core's disbursement date (number, due date, principal, interest and total). A schedule that differs, or an account that cannot be stored, fails the attempt with a recorded `lastError` and `BOOKING_FAILED` instead of an error response.

#### Scenario: Schedule that differs from the agreed terms is rejected
- **GIVEN** the core returns a schedule whose columns sum exactly but whose first two rows split interest differently from ADR 0002 R4
- **WHEN** the booking runs
- **THEN** no account is stored, the application is `BOOKING_FAILED`, `lastError` names the first differing row, and a `BOOKING_FAILED` activity entry by `SYSTEM` is written

### Requirement: Fixed payout destination
The booking SHALL record the payout destination (the applicant's disbursement account) at submission. Every payout attempt pays, and records, that destination; the database rejects changing it.

#### Scenario: Destination fixed at submission
- **GIVEN** a booking was submitted when Maria Santos' disbursement account was "Synthetic Savings ••4410"
- **WHEN** her account on file changes before a payout retry
- **THEN** the retry pays and records "Synthetic Savings ••4410"

### Requirement: Failure handling and safe retry
When the core is unavailable or times out, the application SHALL become `BOOKING_FAILED`. When the account was created but the payout failed, it becomes `BOOKED`. Loan operations or a supervisor retries with `POST /applications/:id/booking/retry`, reusing the same keys and resuming where it stopped, so a retry never creates a second account or payout.

#### Scenario: Core outage then retry
- **GIVEN** the core-banking simulator is in `OUTAGE` mode
- **WHEN** Ella approves the booking
- **THEN** the application is `BOOKING_FAILED` with `attempts` 1 and a `lastError`, no account exists, and after the simulator returns to `NORMAL` a retry by Marco makes it `DISBURSED` with `attempts` 2 and the same keys

#### Scenario: Core created the account but the answer was lost
- **GIVEN** the core-banking simulator is in `TIMEOUT_AFTER_CREATE` mode
- **WHEN** Ella approves the booking, the simulator returns to `NORMAL`, and Marco retries
- **THEN** the first attempt leaves `BOOKING_FAILED`, the retry returns the account the core already created for the same key, the application is `DISBURSED`, and the core holds exactly one account for that key

#### Scenario: Payout failure then retry
- **GIVEN** the disbursement simulator is in `OUTAGE` mode
- **WHEN** Ella approves the booking
- **THEN** the application is `BOOKED` with the account stored and no payout, and after the simulator returns to `NORMAL` a retry makes it `DISBURSED` with exactly one payout for the disbursement key

#### Scenario: Retry outside a failed booking
- **WHEN** a retry is posted for an application that is `BOOKING_PENDING_CHECK` or `DISBURSED`
- **THEN** the response is 409 `application/problem+json` naming the current status

#### Scenario: Concurrent retries
- **WHEN** two retries for the same `BOOKING_FAILED` application arrive at the same time
- **THEN** one completes the booking, the other gets 409, and the core and payout each hold exactly one record for the keys

#### Scenario: Role not allowed to retry
- **WHEN** `paolo.tan`, `rina.aquino` or `diane.yu` posts a retry
- **THEN** each response is 403 `application/problem+json`

### Requirement: Booking reads
`GET /applications/:id/booking` SHALL return the booking (keys, maker, checker, attempts, last error, account number, disbursement) and `GET /loan-accounts/:accountNumber` the account with its instalments, totals and `reconciled` true, to every staff role. Both return 404 when there is none.

#### Scenario: Read the booking and the account
- **WHEN** `diane.yu` reads the F1 booking and then its loan account
- **THEN** both responses are 200, and the account shows the borrower name, the masked disbursement account, 24 instalments and `reconciled` true

#### Scenario: Nothing booked yet
- **WHEN** the booking of a `DOCUMENTS_SIGNED` application or an unknown account number is read
- **THEN** each response is 404 `application/problem+json`

### Requirement: Booking records are permanent
The loan account and its instalments SHALL be append-only: the database rejects updates and deletes. The booking record changes only through the booking actions, and its keys never change once issued.

#### Scenario: Loan account cannot be altered
- **WHEN** any process tries to update or delete a `loan_account` or `repayment_instalment` row, or change a booking's idempotency key
- **THEN** the database rejects the statement with an error

### Requirement: Booking activity
Every booking step SHALL write case activity: `BOOKING_SUBMITTED` (maker, `DOCUMENTS_SIGNED` → `BOOKING_PENDING_CHECK`, with the keys), `BOOKING_APPROVED` (checker) or `BOOKING_RETRIED` (actor), each with the before and after status of the attempt, and `SYSTEM` entries `LOAN_ACCOUNT_CREATED`, `FUNDS_DISBURSED`, `BOOKING_FAILED` or `DISBURSEMENT_FAILED` with the details.

#### Scenario: F1 booking activity
- **WHEN** the F1 booking is submitted and approved
- **THEN** the activity ends with `BOOKING_SUBMITTED` by Marco Bautista, `BOOKING_APPROVED` by Ella Reyes (`BOOKING_PENDING_CHECK` → `DISBURSED`), `LOAN_ACCOUNT_CREATED` and `FUNDS_DISBURSED` by `SYSTEM`

#### Scenario: Failure and retry activity
- **WHEN** a core outage fails the first attempt and a retry succeeds
- **THEN** the activity shows `BOOKING_APPROVED` (`BOOKING_PENDING_CHECK` → `BOOKING_FAILED`), `BOOKING_FAILED` by `SYSTEM` with the error, then `BOOKING_RETRIED` (`BOOKING_FAILED` → `DISBURSED`), `LOAN_ACCOUNT_CREATED` and `FUNDS_DISBURSED`
