# loan-offer Specification

## Purpose

Turns an approved application into a signed offer: it fixes the approved terms, computes the disclosure figures the borrower agrees to (fee, net proceeds, instalments, effective interest rate), and records the borrower's simulated acceptance and e-signature of the loan documents.

## Requirements

### Requirement: Approved terms
The offer SHALL use the approved terms of the application: for an application approved by an approver, the terms of its latest `APPROVE` approver decision; for an auto-approved application, the requested amount and tenor with the automated decision's indicative rate, interest and total.

#### Scenario: Terms of an auto-approved application
- **WHEN** the offer for the auto-approved F1 application (Maria Santos, ₱150,000 / 24 months) is created
- **THEN** it has `amountCentavos` "15000000", `tenorMonths` 24, `monthlyRatePct` "1.2", `interestCentavos` "4320000", `totalRepayableCentavos` "19320000" and `termsSource` "AUTOMATED_DECISION"

#### Scenario: Terms of an approver-approved application
- **WHEN** the offer for the F2 application approved by Rina Aquino at ₱120,000 / 36 months is created
- **THEN** it has `amountCentavos` "12000000", `tenorMonths` 36, `monthlyRatePct` "1.6", `interestCentavos` "6912000", `totalRepayableCentavos` "18912000" and `termsSource` "APPROVER_DECISION"

### Requirement: Disclosure figures
The offer SHALL record: `processingFeeCentavos` (2% of the amount, rounded half-up to the whole peso), `netProceedsCentavos` (amount − fee), `instalmentCentavos` and `lastInstalmentCentavos` (ADR 0002 R4), `effectiveAnnualRatePct` (2 places), and the late-payment penalty text "3% of amount due per month".

#### Scenario: F1 disclosure
- **WHEN** the F1 offer is created
- **THEN** the fee is "300000", net proceeds "14700000", instalment and last instalment "805000", and `effectiveAnnualRatePct` "31.57"

#### Scenario: F2 disclosure
- **WHEN** the F2 offer is created
- **THEN** the fee is "240000", net proceeds "11760000", instalment "525333", last instalment "525345", and `effectiveAnnualRatePct` "39.83"

#### Scenario: Fee rounding
- **WHEN** the fee is computed for ₱20,025.00 and ₱20,075.00
- **THEN** the fees are ₱401.00 ("40100", from ₱400.50) and ₱402.00 ("40200", from ₱401.50)

### Requirement: Simulated offer acceptance and e-signature
`POST /applications/:id/simulated-acceptance` SHALL simulate the borrower accepting the offer and e-signing the loan agreement, disclosure statement and promissory note on an `APPROVED` application. It signs through the e-signature port, stores the offer, sets `DOCUMENTS_SIGNED`, and returns 201 with the offer and `applicationStatus`. Loan officers and loan operations may call it; 404 when `SIMULATOR_CONTROLS_ENABLED` is `false`.

#### Scenario: F1 offer accepted and signed
- **GIVEN** the F1 application is `APPROVED`
- **WHEN** `marco.bautista` posts the simulated acceptance
- **THEN** the response is 201 with the offer, `documents` listing the three documents, a `signature` with `provider` "SimESign", `simulated` true and an envelope reference, and `applicationStatus` "DOCUMENTS_SIGNED"

#### Scenario: Acceptance outside approval
- **WHEN** the simulated acceptance is posted for an application that is `REFERRED`, or already `DOCUMENTS_SIGNED`
- **THEN** the response is 409 `application/problem+json` naming the current status, and no second offer is stored

#### Scenario: E-signature unavailable
- **GIVEN** the e-signature simulator is in `OUTAGE` or `TIMEOUT` mode
- **WHEN** the simulated acceptance is posted
- **THEN** the response is 503 `application/problem+json` with the detail "The e-signature service is unavailable; nothing was signed. Try again.", no offer is stored, and the application stays `APPROVED`

#### Scenario: Role not allowed to simulate acceptance
- **WHEN** `rina.aquino`, `ella.reyes` or `diane.yu` posts the simulated acceptance
- **THEN** each response is 403 `application/problem+json`

#### Scenario: Unknown or malformed application id
- **WHEN** the simulated acceptance is posted, or the offer is read, for an id that does not exist or one that is not a UUID
- **THEN** the response is 404 or 400 `application/problem+json` respectively

#### Scenario: Acceptance requires sign-in
- **WHEN** a request without a token posts the simulated acceptance or reads an offer
- **THEN** the response is 401 `application/problem+json`

#### Scenario: Concurrent acceptances
- **WHEN** two simulated acceptances for the same `APPROVED` application arrive at the same time
- **THEN** exactly one stores an offer (201) and the other gets 409

#### Scenario: Simulated acceptance disabled
- **GIVEN** `SIMULATOR_CONTROLS_ENABLED` is `false`
- **WHEN** an officer posts the simulated acceptance
- **THEN** the response is 404

### Requirement: Offer record and read
Each application SHALL have at most one offer, stored once and never changed: the database rejects a second offer and any update or delete. `GET /applications/:id/offer` returns it to every staff role, and 404 with "This application has no signed offer yet." when there is none.

#### Scenario: Offer read
- **WHEN** `ella.reyes` reads the F2 offer
- **THEN** the response is 200 with the terms, disclosure figures, documents and signature

#### Scenario: No offer yet
- **WHEN** the offer of an `APPROVED` application without an acceptance is read
- **THEN** the response is 404 with the detail "This application has no signed offer yet."

#### Scenario: Offer cannot be altered
- **WHEN** any process tries to update or delete a `loan_offer` row
- **THEN** the database rejects the statement with an error

### Requirement: Offer activity
The acceptance SHALL write a case activity entry `OFFER_ACCEPTED_AND_SIGNED` by the simulated borrower (actor "Borrower (SIMULATED)", role `BORROWER`, `APPROVED` → `DOCUMENTS_SIGNED`) with the envelope reference, the documents and `detail.simulatedBy`.

#### Scenario: Acceptance activity
- **WHEN** the F1 acceptance is recorded
- **THEN** the activity ends with `OFFER_ACCEPTED_AND_SIGNED` by "Borrower (SIMULATED)" from `APPROVED` to `DOCUMENTS_SIGNED`, with `detail.simulated` true, `detail.simulatedBy` the calling user's id, the envelope reference and the documents
