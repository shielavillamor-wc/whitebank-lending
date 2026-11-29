# Spec Delta

## MODIFIED Requirements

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
