# loan-products Specification

## Purpose

Exposes the configured loan products and their limits and pricing, so application capture, validation and decisioning all read one versioned source of product rules.

## Requirements

### Requirement: Seeded personal loan product
The system SHALL provide a seeded Personal Loan product with code `PL`, amount range ₱20,000–₱500,000, tenor range 6–36 months, auto-approval limit ₱300,000, monthly add-on rates by grade (A 1.2%, B 1.4%, C 1.6%, D 1.8%, E 2.0%) and config version `v6`.

#### Scenario: Product limits returned exactly
- **GIVEN** a signed-in loan officer
- **WHEN** they request product `PL`
- **THEN** the response has `minAmountCentavos` "2000000", `maxAmountCentavos` "50000000", `minTenorMonths` 6, `maxTenorMonths` 36, `autoApprovalLimitCentavos` "30000000" and `configVersion` "v6"

#### Scenario: Pricing by grade returned exactly as configured
- **WHEN** a signed-in user requests product `PL`
- **THEN** `monthlyRatePctByGrade` is `{ "A": "1.2", "B": "1.4", "C": "1.6", "D": "1.8", "E": "2.0" }`

### Requirement: Money and rate wire format
Monetary amounts in API responses SHALL be integer centavos encoded as JSON strings in fields suffixed `Centavos`. Rates SHALL be decimal strings. Neither is ever sent as a JSON number.

#### Scenario: Money fields are integer strings
- **WHEN** a signed-in user requests product `PL`
- **THEN** every `*Centavos` field is a JSON string matching `^-?\d+$`, and every rate is a JSON string matching `^\d+(\.\d+)?$`

### Requirement: Product read access
Any signed-in staff role SHALL be able to list products and read a single product. Unknown product codes MUST return not found.

#### Scenario: List products
- **WHEN** a signed-in approver lists products
- **THEN** the response is 200 and includes `PL`

#### Scenario: Unknown product code
- **WHEN** a signed-in user requests product `XX`
- **THEN** the response is 404 `application/problem+json` with the detail "Loan product XX not found"

#### Scenario: Unauthenticated product request
- **WHEN** a request without a token lists products
- **THEN** the response is 401 `application/problem+json`
