# applicant-records Specification

## Purpose

Holds the synthetic applicant (party) records that loan officers apply on behalf of, with the attributes decisioning and the simulated bureau and AML services read later.

## Requirements

### Requirement: Seeded synthetic applicants
The system SHALL provide seeded synthetic applicants. Each response carries `id`, `fullName`, `dateOfBirth`, `age`, `employer`, `declaredIncomeCentavos`, `verifiedIncomeCentavos` (null if unverified), `obligationsCentavos`, `customerSince` (null if new to bank), `bureauFile` (`FULL`, `THIN` or `NONE`), `sanctionsFlag`, `existingDefault` and `governmentIdMasked`. Age is computed against the server's current date.

#### Scenario: Demo applicants present
- **GIVEN** a freshly seeded database
- **WHEN** a loan officer lists applicants
- **THEN** the list contains Maria Santos, Joel Reyes, Ramon Cruz, Nico Villareal and Liza Navarro

#### Scenario: F1 applicant attributes
- **GIVEN** the current date is 2026-11-28
- **WHEN** a loan officer reads Maria Santos
- **THEN** `age` is 31, `employer` "Lumen Health Systems", `declaredIncomeCentavos` and `verifiedIncomeCentavos` "7800000", `obligationsCentavos` "1200000", `bureauFile` "FULL", `sanctionsFlag` false and `customerSince` is not null

#### Scenario: F2 applicant attributes
- **GIVEN** the current date is 2026-11-28
- **WHEN** a loan officer reads Joel Reyes
- **THEN** `age` is 27, `employer` "Brightline BPO Services", `declaredIncomeCentavos` "5600000", `verifiedIncomeCentavos` null, `obligationsCentavos` "600000", `bureauFile` "THIN" and `customerSince` null

#### Scenario: Knockout and referral applicants
- **WHEN** a loan officer reads Ramon Cruz, Nico Villareal and Liza Navarro
- **THEN** Ramon Cruz has `sanctionsFlag` true; Nico Villareal has `obligationsCentavos` "1850000" and `verifiedIncomeCentavos` "7000000"; Liza Navarro has `declaredIncomeCentavos` "8500000" and `verifiedIncomeCentavos` "6400000"

### Requirement: Applicant read access by role
Loan officers, approvers and compliance SHALL be able to list and read applicants. Loan operations and loan operations supervisors MUST NOT access the applicant directory.

#### Scenario: Officer reads an applicant
- **WHEN** a signed-in loan officer requests an applicant by id
- **THEN** the response is 200 with the applicant record

#### Scenario: Loan operations denied
- **WHEN** a signed-in loan operations user lists applicants or requests an applicant by id
- **THEN** both responses are 403 `application/problem+json`

#### Scenario: Loan operations supervisor denied
- **WHEN** a signed-in loan operations supervisor lists applicants
- **THEN** the response is 403 `application/problem+json`

#### Scenario: Unknown applicant id
- **WHEN** a signed-in loan officer requests an applicant id that does not exist
- **THEN** the response is 404 `application/problem+json`

#### Scenario: Malformed applicant id
- **WHEN** a signed-in loan officer requests an applicant with an id that is not a valid UUID
- **THEN** the response is 400 `application/problem+json`

### Requirement: Government ID masking
The API SHALL never return an applicant's full government ID. Responses include only a masked form showing the last four digits.

#### Scenario: Masked ID in responses
- **WHEN** any permitted role reads an applicant
- **THEN** `governmentIdMasked` matches `PSN-••••-••••-\d{4}` and the response contains no other field holding the government ID
