# ADR 0003: Deny-by-default authorization

- Status: Accepted (owner sign-off 2026-11-28)
- Date: 2026-11-28

## Context
Req 1.2 requires role permissions to be enforced on the backend so a user cannot view or act outside their role, even by bypassing the UI. A per-endpoint opt-in guard fails open when someone forgets it.

## Decision
Two global guards run on every route: authentication (valid bearer token), then authorization (`@Roles(...)` metadata). Routes opt out of authentication only with `@Public()`. The authorization guard reloads the user from the database on each request, so role changes and deactivation apply immediately.

## Rules
- R1: Every controller route declares `@Public()` or `@Roles(...)`. A route with neither returns 403 to every authenticated user.
- R2: Authorization decisions use the role stored in the database at request time, not the role claim in the token.
- R3: A deactivated user receives 401 on their next request, even with an unexpired token.
- R4: Action-level rules that depend on case data, such as maker-checker (actor ≠ preparer) and approver authority limits, are enforced in services inside the same transaction as the state change, in addition to the role guard.
- R5: Role-guard failures return 403 problem+json with the detail `Your role (<ROLE>) is not permitted to perform this action.` Action-level refusals under R4 (maker-checker, authority limits) also return 403 problem+json, with a detail that names the specific rule (clarified with the owner 2026-11-28).

## Reconsider if
SSO/MFA from the WhiteBank backoffice identity module (LND-PLT-001) becomes available. Authentication would be replaced, and R1–R5 would stay.
