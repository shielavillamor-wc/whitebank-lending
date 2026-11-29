# simulated-services Specification

## Purpose

Stands in for the external credit bureau and AML screening providers, which are not available for this release. Each simulated service sits behind its own port so a real provider can replace it without changing workflow or decision logic, labels its output as simulated, and can be switched into failure modes for demonstration and testing.

## Requirements

### Requirement: Simulated providers behind ports
The credit bureau and AML screening SHALL be reached only through ports (`CreditBureauPort`, `AmlScreeningPort`) in `packages/contracts`, implemented by simulators in `apps/api/src/simulators/`. Decision logic depends only on the ports. Every simulated response carries `simulated: true` and a simulator `provider` name, shown in the UI as a SIMULATED label. Simulators derive responses from the synthetic applicant record and never call a network service.

#### Scenario: Simulated bureau report
- **WHEN** the decision pipeline requests a bureau report for Joel Reyes
- **THEN** the report has `provider` "SimBureau", `simulated` true, `fileType` "THIN", `tradeLines` 1, `existingDefault` false and `recentMissedPayment` false

#### Scenario: Simulated AML screening
- **WHEN** the decision pipeline screens Ramon Cruz and Maria Santos
- **THEN** both results have `provider` "SimAML" and `simulated` true; Ramon Cruz has `match` true with list "Synthetic sanctions list", and Maria Santos has `match` false

#### Scenario: Simulated output is labelled in decision records
- **WHEN** any decision record is read
- **THEN** its stored bureau and AML inputs carry `simulated` true

### Requirement: Failure toggles
Each simulator SHALL support modes `NORMAL`, `OUTAGE` (fails immediately) and `TIMEOUT` (no answer before `PROVIDER_TIMEOUT_MS`, default 2000 ms), held in memory and reset to `NORMAL` on restart. Any signed-in staff role can list modes with `GET /simulators`; every role except compliance (read-only) can change one with `PUT /simulators/:service`. Each change is logged with the actor. Both endpoints respond 404 when `SIMULATOR_CONTROLS_ENABLED` is `false`.

#### Scenario: List simulators
- **WHEN** a signed-in user requests `GET /simulators`
- **THEN** the response lists `credit-bureau`, `aml-screening`, `statement-analysis`, `e-signature`, `core-banking` and `disbursement`, each with `mode` "NORMAL" and `simulated` true

#### Scenario: Switch the bureau to outage and back
- **WHEN** a signed-in user puts `{ "mode": "OUTAGE" }` to `/simulators/credit-bureau`, then `{ "mode": "NORMAL" }`
- **THEN** each response is 200 with the new mode, and decisions made in between are referred with `R07`

#### Scenario: Invalid mode
- **WHEN** a user puts `{ "mode": "BROKEN" }` to `/simulators/credit-bureau`
- **THEN** the response is 400 with an error for field `mode`

#### Scenario: Unknown service
- **WHEN** a user puts a mode to `/simulators/fraud-screening`
- **THEN** the response is 404 `application/problem+json`

#### Scenario: Controls require sign-in
- **WHEN** a request without a token calls `GET /simulators` or `PUT /simulators/credit-bureau`
- **THEN** the response is 401

#### Scenario: Controls disabled
- **GIVEN** `SIMULATOR_CONTROLS_ENABLED` is `false`
- **WHEN** a signed-in user calls `PUT /simulators/credit-bureau`
- **THEN** the response is 404

#### Scenario: Compliance cannot change a simulator
- **WHEN** `diane.yu` puts `{ "mode": "OUTAGE" }` to `/simulators/credit-bureau`
- **THEN** the response is 403 `application/problem+json` with the role-guard detail and the mode stays `NORMAL`, while `GET /simulators` still answers 200

### Requirement: Simulated statement analysis
Bank-statement analysis SHALL be reached only through a `StatementAnalysisPort` in `packages/contracts`, implemented by a simulator in `apps/api/src/simulators/` with provider name `SimStatements`. It derives the average salary credit (the synthetic statement income, or the declared income when none is set) and recurring obligations over 3 months from the applicant record, returns `simulated: true`, and never calls a network service.

#### Scenario: Simulated analysis for Joel Reyes
- **WHEN** the statement analysis runs for Joel Reyes
- **THEN** the result has `provider` "SimStatements", `simulated` true, `months` 3, `averageSalaryCreditCentavos` "5480000" and `recurringObligationsCentavos` "600000"

#### Scenario: Statement analysis outage
- **GIVEN** the `statement-analysis` simulator is in `OUTAGE` or `TIMEOUT` mode
- **WHEN** the analysis is requested
- **THEN** it fails with the provider-unavailable error for that reason within the provider deadline

### Requirement: Simulated e-signature, core banking and disbursement
E-signature, core banking and disbursement SHALL be reached only through `ESignaturePort`, `CoreBankingPort` and `DisbursementPort` in `packages/contracts`, implemented by simulators `SimESign`, `SimCore` and `SimPayouts` in `apps/api/src/simulators/`. Each returns `simulated: true` and a provider name, keeps its own synthetic records, and never calls a network service.

#### Scenario: Simulated core is idempotent by key
- **WHEN** the simulated core is asked twice to create a loan account with the same idempotency key
- **THEN** both answers carry the same account number and schedule, and it holds one account for that key

#### Scenario: Simulated payout is idempotent by key
- **WHEN** the simulated payout service is asked twice to pay with the same idempotency key
- **THEN** both answers carry the same payout reference, and it holds one payout for that key

#### Scenario: Simulated e-signature
- **WHEN** the e-signature simulator signs the three loan documents for Maria Santos
- **THEN** the result has `provider` "SimESign", `simulated` true, an envelope reference and a signed time

### Requirement: Core failure after creation
The `core-banking` simulator SHALL also support mode `TIMEOUT_AFTER_CREATE`: it stores the account for the key, then gives no answer before the provider deadline. Other simulators reject that mode with 400.

#### Scenario: Account created but the answer lost
- **GIVEN** the `core-banking` simulator is in `TIMEOUT_AFTER_CREATE` mode
- **WHEN** an account is requested with a new key
- **THEN** the caller gets a timeout, and the simulator holds the account for that key

#### Scenario: Mode not supported by the service
- **WHEN** a user puts `{ "mode": "TIMEOUT_AFTER_CREATE" }` to `/simulators/credit-bureau`
- **THEN** the response is 400 with an error for field `mode`
