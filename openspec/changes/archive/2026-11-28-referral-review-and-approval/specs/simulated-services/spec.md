# Spec Delta

## ADDED Requirements

### Requirement: Simulated statement analysis
Bank-statement analysis SHALL be reached only through a `StatementAnalysisPort` in `packages/contracts`, implemented by a simulator in `apps/api/src/simulators/` with provider name `SimStatements`. It derives the average salary credit (the synthetic statement income, or the declared income when none is set) and recurring obligations over 3 months from the applicant record, returns `simulated: true`, and never calls a network service.

#### Scenario: Simulated analysis for Joel Reyes
- **WHEN** the statement analysis runs for Joel Reyes
- **THEN** the result has `provider` "SimStatements", `simulated` true, `months` 3, `averageSalaryCreditCentavos` "5480000" and `recurringObligationsCentavos` "600000"

#### Scenario: Statement analysis outage
- **GIVEN** the `statement-analysis` simulator is in `OUTAGE` or `TIMEOUT` mode
- **WHEN** the analysis is requested
- **THEN** it fails with the provider-unavailable error for that reason within the provider deadline

## MODIFIED Requirements

### Requirement: Failure toggles
Each simulator SHALL support modes `NORMAL`, `OUTAGE` (fails immediately) and `TIMEOUT` (no answer before `PROVIDER_TIMEOUT_MS`, default 2000 ms), held in memory and reset to `NORMAL` on restart. Any signed-in staff role can list modes with `GET /simulators` and change one with `PUT /simulators/:service`. Each change is logged with the actor. Both endpoints respond 404 when `SIMULATOR_CONTROLS_ENABLED` is `false`.

#### Scenario: List simulators
- **WHEN** a signed-in user requests `GET /simulators`
- **THEN** the response lists `credit-bureau`, `aml-screening` and `statement-analysis`, each with `mode` "NORMAL" and `simulated` true

#### Scenario: Switch the bureau to outage and back
- **WHEN** a signed-in user puts `{ "mode": "OUTAGE" }` to `/simulators/credit-bureau`, then `{ "mode": "NORMAL" }`
- **THEN** each response is 200 with the new mode, and decisions made in between are referred with `R07`

#### Scenario: Invalid mode
- **WHEN** a user puts `{ "mode": "BROKEN" }` to `/simulators/credit-bureau`
- **THEN** the response is 400 with an error for field `mode`

#### Scenario: Unknown service
- **WHEN** a user puts a mode to `/simulators/core-banking`
- **THEN** the response is 404 `application/problem+json`

#### Scenario: Controls require sign-in
- **WHEN** a request without a token calls `GET /simulators` or `PUT /simulators/credit-bureau`
- **THEN** the response is 401

#### Scenario: Controls disabled
- **GIVEN** `SIMULATOR_CONTROLS_ENABLED` is `false`
- **WHEN** a signed-in user calls `PUT /simulators/credit-bureau`
- **THEN** the response is 404
