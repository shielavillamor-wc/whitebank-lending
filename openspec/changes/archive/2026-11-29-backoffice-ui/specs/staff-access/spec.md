# Spec Delta

## ADDED Requirements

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
