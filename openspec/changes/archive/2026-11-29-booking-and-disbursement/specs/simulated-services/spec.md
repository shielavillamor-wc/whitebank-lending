# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Failure toggles
Each simulator SHALL support modes `NORMAL`, `OUTAGE` (fails immediately) and `TIMEOUT` (no answer before `PROVIDER_TIMEOUT_MS`, default 2000 ms), held in memory and reset to `NORMAL` on restart. Any signed-in staff role can list modes with `GET /simulators` and change one with `PUT /simulators/:service`. Each change is logged with the actor. Both endpoints respond 404 when `SIMULATOR_CONTROLS_ENABLED` is `false`.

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

