# staff-access Specification

## Purpose

Identifies bank staff using the WhiteBank Lending API and restricts each endpoint to the roles allowed to use it, so segregation of duties holds even when the UI is bypassed.

## Requirements

### Requirement: Seeded staff roles
The system SHALL provide seeded demo staff accounts covering the roles loan officer, approver, loan operations, loan operations supervisor and compliance. Each account has exactly one role. An approver account carries an approval authority amount and the risk grades it may approve.

#### Scenario: Seeded accounts exist with their roles
- **GIVEN** a freshly seeded database
- **WHEN** each seeded user signs in
- **THEN** `paolo.tan` has role `LOAN_OFFICER`, `rina.aquino` has role `APPROVER`, `marco.bautista` has role `LOAN_OPERATIONS`, `ella.reyes` has role `LOAN_OPS_SUPERVISOR` and `diane.yu` has role `COMPLIANCE`

#### Scenario: Approver authority is exposed
- **WHEN** `rina.aquino` requests her identity
- **THEN** the response has `authorityLimitCentavos` "100000000" (₱1,000,000.00) and `approvableGrades` ["A", "B", "C"]

#### Scenario: Re-running the seed does not duplicate accounts
- **GIVEN** the seed has already run
- **WHEN** the seed runs again
- **THEN** each seeded username exists exactly once

### Requirement: Demo sign-in
The system SHALL let an active seeded staff user sign in with a username and the demo password, returning a signed bearer token that expires. Invalid credentials MUST be rejected without revealing whether the username exists.

#### Scenario: Successful sign-in
- **WHEN** a client posts valid credentials for `paolo.tan` to `POST /auth/login`
- **THEN** the response is 200 with `accessToken`, `expiresAt`, and `user` containing `id`, `username`, `displayName` and `role`

#### Scenario: Wrong password
- **WHEN** a client posts `paolo.tan` with an incorrect password
- **THEN** the response is 401 `application/problem+json` with the detail "Invalid username or password"

#### Scenario: Unknown username
- **WHEN** a client posts a username that does not exist
- **THEN** the response is 401 with the same detail as for a wrong password

#### Scenario: Incomplete sign-in request
- **WHEN** a client posts a body with the password missing
- **THEN** the response is 400 `application/problem+json` whose `errors` include `{ field: "password" }`

### Requirement: Current user identity
The system SHALL return the signed-in user's identity, role and (for approvers) authority from `GET /auth/me`.

#### Scenario: Identity returned for a valid token
- **GIVEN** `marco.bautista` holds a valid token
- **WHEN** he requests `GET /auth/me`
- **THEN** the response is 200 with username `marco.bautista` and role `LOAN_OPERATIONS`

#### Scenario: Expired or tampered token
- **WHEN** a request presents an expired token or one whose signature does not verify
- **THEN** the response is 401 `application/problem+json`

### Requirement: Deny-by-default authorization
Every API endpoint SHALL require a valid token and an explicitly allowed role, unless the endpoint is explicitly declared public. An endpoint that declares no allowed roles MUST reject every authenticated user. Authorization MUST use the user's role and active status as stored at request time.

#### Scenario: Missing token
- **WHEN** a request without an Authorization header calls a protected endpoint
- **THEN** the response is 401 `application/problem+json`

#### Scenario: Role not allowed
- **GIVEN** `marco.bautista` (loan operations) holds a valid token
- **WHEN** he requests the applicant list, which is limited to loan officer, approver and compliance
- **THEN** the response is 403 `application/problem+json` with the detail "Your role (LOAN_OPERATIONS) is not permitted to perform this action."

#### Scenario: Endpoint with no declared roles
- **GIVEN** an endpoint that declares neither public access nor allowed roles
- **WHEN** any authenticated user calls it
- **THEN** the response is 403

#### Scenario: Public endpoint
- **WHEN** an unauthenticated client calls `POST /auth/login` or `GET /health`
- **THEN** the request is processed without a token

#### Scenario: Role change applies to an existing token
- **GIVEN** `diane.yu` holds a valid token issued while her role was `COMPLIANCE`
- **WHEN** her stored role is changed to `LOAN_OPERATIONS` and she then lists applicants
- **THEN** the response is 403

#### Scenario: Deactivated user locked out
- **GIVEN** `paolo.tan` holds a valid, unexpired token
- **WHEN** his account is deactivated and he calls `GET /auth/me`
- **THEN** the response is 401, and a new sign-in attempt is also rejected with 401 and the detail "Invalid username or password"

### Requirement: Problem details error format
The API SHALL return client and authorization errors as RFC 9457 `application/problem+json` with `type`, `title`, `status`, `detail` and `instance`. Validation errors MUST also list each invalid field and the reason.

#### Scenario: Validation error body
- **WHEN** a request fails input validation
- **THEN** the response has content type `application/problem+json`, status 400, and an `errors` array of `{ field, message }`

#### Scenario: Errors never leak internals
- **WHEN** an unexpected server error occurs
- **THEN** the response is 500 `application/problem+json` with a generic detail and no stack trace or SQL text

### Requirement: Sign-in rate limit per client
`POST /auth/login` SHALL allow at most `LOGIN_RATE_LIMIT` attempts per minute per client IP, then answer 429 "Too many sign-in attempts. Wait a minute and try again.". When `TRUST_PROXY` is set, the client IP is taken from `X-Forwarded-For` as forwarded by the trusted hops (the backoffice server), so each staff member keeps their own limit; when it is not set, the connecting address is used.

#### Scenario: Separate limits behind the backoffice
- **GIVEN** the API runs with `TRUST_PROXY` set to `loopback` and `LOGIN_RATE_LIMIT` 3
- **WHEN** one client IP (`X-Forwarded-For: 203.0.113.10`) fails sign-in 3 times and another (`203.0.113.20`) then signs in
- **THEN** the first client's fourth attempt gets 429 with that detail, and the second client's sign-in succeeds

#### Scenario: Forwarded address ignored without trust
- **GIVEN** `TRUST_PROXY` is not set and `LOGIN_RATE_LIMIT` is 3
- **WHEN** 4 sign-in attempts arrive from one connection with different `X-Forwarded-For` values
- **THEN** the fourth gets 429, because the forwarded header is not trusted
