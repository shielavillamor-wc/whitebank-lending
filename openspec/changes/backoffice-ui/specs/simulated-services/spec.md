# Spec Delta

## MODIFIED Requirements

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
