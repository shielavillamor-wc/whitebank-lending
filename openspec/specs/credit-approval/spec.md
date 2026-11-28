# credit-approval Specification

## Purpose

Lets an approver decide a recommended application: approve it within their personal authority as a different person from the recommender, decline it, or return it to the officer, with the second approval of above-threshold overrides made explicit.

## Requirements

### Requirement: Approver decision
An approver SHALL act on a `PENDING_APPROVAL` application with `POST /applications/:id/approval-decision`, sending `action` `APPROVE`, `DECLINE` (with a `declineReason` `D01`–`D03`) or `RETURN` (with a `note`). It decides the application's latest recommendation. `APPROVE` sets `APPROVED` with the approved terms from that recommendation; `DECLINE` sets `DECLINED`; `RETURN` sets `REFERRED`. The response is 201 with the approver decision and `applicationStatus`.

#### Scenario: Rina approves the F2 counter-offer
- **GIVEN** the F2 counter-offer (₱120,000 over 36 months, override `ABOVE`) is `PENDING_APPROVAL`
- **WHEN** `rina.aquino` approves with `overrideAcknowledged` true
- **THEN** the response is 201 with approved terms `amountCentavos` "12000000", `tenorMonths` 36, `monthlyRatePct` "1.6", `interestCentavos` "6912000" and `totalRepayableCentavos` "18912000", and the application is `APPROVED`

#### Scenario: Approver declines
- **WHEN** an approver declines a pending application with `declineReason` "D01"
- **THEN** the application is `DECLINED` and the decision records the reason

#### Scenario: Approver confirms a recommended decline
- **GIVEN** the officer recommended `DECLINE`
- **WHEN** the approver posts `DECLINE` with a reason
- **THEN** the application is `DECLINED`, while posting `APPROVE` instead returns 409

#### Scenario: Return to the officer
- **WHEN** an approver returns a pending application with a note
- **THEN** the application is `REFERRED`, and the officer can submit a new recommendation

#### Scenario: Approval uses the latest recommendation
- **GIVEN** a pending recommendation of ₱150,000 was returned to the officer, who then recommended ₱120,000
- **WHEN** the approver approves
- **THEN** the approved terms are ₱120,000, taken from the latest recommendation

#### Scenario: Concurrent approver decisions
- **WHEN** two approver decisions (an approve and a return) for the same pending application arrive at the same time
- **THEN** exactly one succeeds, the other gets 409, and exactly one approver decision is stored

#### Scenario: Unknown or malformed application id
- **WHEN** an approver posts a decision for an application id that does not exist, or one that is not a UUID
- **THEN** the response is 404 or 400 `application/problem+json` respectively

#### Scenario: Invalid approver input
- **WHEN** an approver posts `DECLINE` without a `declineReason`, `RETURN` without a `note`, or an unknown `action`
- **THEN** the response is 400 with an error for the missing or invalid field

#### Scenario: Decision outside pending approval
- **WHEN** an approver acts on an application that is `REFERRED` or already `APPROVED`
- **THEN** the response is 409 `application/problem+json` naming the current status, and nothing is recorded

#### Scenario: Role not allowed to decide
- **WHEN** `paolo.tan`, `marco.bautista`, `ella.reyes` or `diane.yu` posts an approver decision
- **THEN** each response is 403 `application/problem+json`

### Requirement: Maker-checker on approval
The approving user MUST NOT be the officer who submitted the recommendation being approved. The check compares user ids inside the same transaction as the status change, so it holds even if a user's role changes between the two steps.

#### Scenario: Recommender cannot approve their own recommendation
- **GIVEN** a test officer submits a recommendation and is then given the `APPROVER` role with ₱1,000,000 authority for grades A–C
- **WHEN** that user approves the application
- **THEN** the response is 403 `application/problem+json` with the detail "You recommended this application; a different approver must decide it." and the application stays `PENDING_APPROVAL`

### Requirement: Acting user checked at decision time
Every review and approval action SHALL re-read the acting user inside its transaction. A user deactivated after signing in gets 401, and a user whose stored role no longer allows the action gets 403 with the role-guard detail, even when the change lands while the request waits for the application lock.

#### Scenario: Approver changed while the decision waited
- **GIVEN** an approver's request has passed the role guard
- **WHEN** their role is changed to `LOAN_OFFICER`, or they are deactivated, before the decision transaction runs
- **THEN** the decision is refused with 403 or 401 respectively, nothing is recorded, and the application stays `PENDING_APPROVAL`

### Requirement: Approval authority
An approver SHALL approve only when the amount is within their authority limit and the automated decision's grade is one of their approvable grades. Otherwise the response is 403 "This approval is above your authority (<limit>, grades <grades>)." and the application stays `PENDING_APPROVAL`. Decline and return are not limited.

#### Scenario: Amount above the approver's limit
- **GIVEN** a test approver with ₱100,000 authority for grades A–C
- **WHEN** they approve the ₱120,000 F2 counter-offer
- **THEN** the response is 403 with the detail "This approval is above your authority (₱100,000.00, grades A–C)."

#### Scenario: Grade outside the approver's grades
- **GIVEN** a pending application whose automated decision has grade D (referred while AML screening was unavailable)
- **WHEN** `rina.aquino` approves it
- **THEN** the response is 403 with the detail "This approval is above your authority (₱1,000,000.00, grades A–C)."

#### Scenario: Authority detail formats
- **WHEN** the authority detail is built for a ₱1,000,000.00 limit with grades A, B, C; a ₱1,000,000.00 limit with grades A and C; no limit with grades A, B, C; and a ₱1,000,000.00 limit with no grades
- **THEN** the details are "This approval is above your authority (₱1,000,000.00, grades A–C).", "This approval is above your authority (₱1,000,000.00, grades A, C).", "This approval is above your authority (no approval limit, grades A–C)." and "This approval is above your authority (₱1,000,000.00, grades none)." respectively

#### Scenario: Decline is not limited by authority
- **WHEN** the test approver with ₱100,000 authority declines the ₱120,000 counter-offer
- **THEN** the application is `DECLINED`

### Requirement: Second approval of above-threshold overrides
Approving a recommendation whose override level is `ABOVE` MUST include `overrideAcknowledged` true, which records the approval as the required second approval (`secondApprovalOfOverride` true). For other recommendations the flag is optional, stored as sent (default false), and `secondApprovalOfOverride` is false.

#### Scenario: Above-threshold override without acknowledgement
- **WHEN** `rina.aquino` approves the F2 counter-offer without `overrideAcknowledged`
- **THEN** the response is 400 with an error for field `overrideAcknowledged` whose message is "This recommendation overrides the requested terms by ₱50,000 or more; confirm that your approval is the required second approval."

#### Scenario: Below-threshold override approves without acknowledgement
- **WHEN** an approver approves a below-threshold counter-offer without `overrideAcknowledged`
- **THEN** the application is `APPROVED`, with `overrideAcknowledged` false and `secondApprovalOfOverride` false

### Requirement: Approval records and activity
Each approver decision SHALL be stored as an append-only record with the approver, the recommendation it decides, the action, reason or note, the acknowledgement and, for approvals, the approved terms. It writes a case activity entry `APPLICATION_APPROVED`, `APPLICATION_DECLINED` or `RETURNED_TO_OFFICER` with the approver, their role and the before and after status.

#### Scenario: Approval activity
- **WHEN** Rina approves the F2 counter-offer
- **THEN** the activity ends with `APPLICATION_APPROVED` by Rina Aquino (`APPROVER`) from `PENDING_APPROVAL` to `APPROVED`, with the approved terms and `secondApprovalOfOverride` true in `detail`

#### Scenario: Decline and return activity
- **WHEN** an approver declines one pending application with "D01" and returns another with a note
- **THEN** their activity ends with `APPLICATION_DECLINED` (`PENDING_APPROVAL` → `DECLINED`, with the reason) and `RETURNED_TO_OFFICER` (`PENDING_APPROVAL` → `REFERRED`, with the note) respectively, each by the approver with role `APPROVER`

#### Scenario: Approver decisions cannot be altered
- **WHEN** any process tries to update or delete an approver decision or a recommendation row
- **THEN** the database rejects the statement with an error
