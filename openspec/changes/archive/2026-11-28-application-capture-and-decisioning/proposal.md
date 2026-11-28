# Proposal

## Why

The MVP has staff, applicants and a product, but no loan case yet. F1 (auto-approve) and F2 (referral) both start with a loan officer capturing an application and the system deciding it automatically: knockouts first, then a score, then decision bands, with reason codes and a reproducible record. Credit Risk scores the decision on consistency and explainability (Req 3.1–3.4), and the engineering lead wants proof that an outage fails safe (Req 6.1). Every later slice (referral review, approval, booking) reads the application and its decision record, so they must exist first.

## What Changes

- **Application capture (Req 2.1–2.3, LND-INT-005/006/007, LND-PC-006):** `POST /applications` lets a loan officer apply for a seeded applicant against product `PL`.
  - Amount and tenor are validated against the pinned product version.
  - The three consents are required, and the terms version, timestamp and channel are stored.
  - A second open application for the same applicant and product is rejected.
  - Each application gets a reference `APP-nnnn` and is pinned to the product config version.
- **Automated decision (Req 3.1–3.4, LND-DEC-002/005/006/007):** right after capture the API gathers data, applies rule set `v4` and scorecard `PL-Score 3.2`, and sets the status to `APPROVED`, `REFERRED` or `DECLINED`.
  - Data comes from the simulated credit bureau, simulated AML screening and the applicant record.
  - Knockouts: age 21–65, sanctions match, existing default. They run first, and a knocked-out case is not scored.
  - Scorecard, grades A–E and PD follow the prototype formula.
  - Decision bands: decline below 600, refer from 600 to 699, approve at 700 and above.
  - Referral triggers: thin or no bureau file, declared vs verified income mismatch above 15%, debt-to-income above 40% after the new instalment, amount above the ₱300,000 auto-approval limit, and score in the referral band.
  - Every decline and referral carries reason codes with staff and borrower wording.
- **Decision record (Req 3.4, Eng. Standard 3):**
  - Each decision is stored once and is immutable: all inputs (bureau report, AML result, applicant and product snapshots, decision date), rule results, triggers, reason codes, score, grade, PD, indicative terms, rule-set version and scorecard version.
  - `GET /decision-records/:id/replay` re-runs the stored inputs through the versioned rules and shows the result is identical.
- **Fail-safe behaviour (Req 6.1):**
  - A bureau or AML outage or timeout never declines a case. It routes the case to referral with a reason code. A knockout found in the data that is available (for example a sanctions match) still declines.
  - If decisioning crashes after capture, the application stays `SUBMITTED` and `POST /applications/:id/decision` can run it again without creating a second decision.
- **Simulated services (Eng. Standards 8–9):**
  - `CreditBureauPort` and `AmlScreeningPort` are added in `packages/contracts`, with simulators in `apps/api/src/simulators/`.
  - Every simulated output carries `simulated: true` and a simulator provider name (`SimBureau`, `SimAML`). The UI shows it as a SIMULATED label.
  - `GET /simulators` and `PUT /simulators/:service` switch each simulator between `NORMAL`, `OUTAGE` and `TIMEOUT` for the failure demo.
- **Read and audit (Req 5.4, LND-WF-011):**
  - Read endpoints: `GET /applications`, `GET /applications/:id`, `GET /applications/:id/activity`, `GET /applications/:id/decision` and `GET /reason-codes`.
  - Every state change writes a case activity entry with actor, role, action, before and after status, and time.
  - `case_activity` and `decision_record` are append-only, enforced by DB triggers. This closes the follow-up from `foundation-auth-and-seed`.
- **ADR 0004** records the decision engine design: a pure function in `packages/core`, versioned rule sets, an immutable record and replay.

## Capabilities

### New Capabilities
- `loan-applications`: capturing, validating and reading loan applications, duplicate protection, status and the case activity history.
- `credit-decisioning`: knockout rules, scorecard, decision bands, referral triggers, reason codes, the immutable decision record and replay, and fail-safe routing when a provider is unavailable.
- `simulated-services`: simulated credit bureau and AML screening behind ports, labelled `SIMULATED`, with failure toggles.

### Modified Capabilities
- None. `applicant-records`, `loan-products` and `staff-access` are read as they are.

## Impact

- **Code:**
  - `packages/core`: decision engine, rule set `v4`, scorecard, reason codes, application statuses.
  - `packages/contracts`: bureau and AML ports.
  - `apps/api`: applications, decisioning and simulators modules, plus migration `1764403200000-applications-and-decisions`.
- **Schema:**
  - `loan_application` gains consent columns and a partial unique index for open applications.
  - New tables: `decision_record` (unique per application) and a reference sequence.
  - Append-only triggers on `case_activity` and `decision_record`.
- **Dependencies:** none new.
- **Out of scope:**
  - Referral review, recommendation, overrides and approval come in the next change. Booking comes after that.
  - The backoffice UI comes in a later change. Its screens consume these endpoints.
  - KYC and fraud checks. The PRD lists them in data gathering, but the brief requires only bureau-driven scoring and a sanctions knockout. KYC is recorded as a deferral.
  - The rules editor, maker-checker on rule sets, champion/challenger, an external decision engine, and case assignment or SLA timers.
- **Assumptions (brief silent):**
  - **Debt-to-income:**
    - The scorecard uses existing obligations divided by income, as the prototype's model does.
    - The 40% cap trigger uses affordability after the new loan: existing obligations plus the indicative instalment at the case's grade rate.
    - The grade is known before the cap is checked, so there is no circularity.
  - **Income:** the verified income is used when present, otherwise the declared income.
  - **Scorecard inputs:**
    - "Stable inflow" means the applicant is an existing bank customer (`customerSince` is set).
    - "Years" means whole years as a customer on the decision date.
    - Seeded applicants have no recent missed payment, so the simulated bureau returns `false` and R04 is exercised by unit tests only.
  - **Reason codes:** the prototype's R01–R04 and R09 are kept, and R05–R08 and R10 are added for the remaining triggers and outcomes (listed in design.md).
  - **Scores:** the computed scores differ slightly from the PRD's illustrative figures: Maria 746 vs 742 (still grade A, approve) and Joel 610 vs 612 (still grade C, refer). The formula is the prototype's, and the PRD numbers cannot be produced by it.
  - **Outage policy:** follows the prototype's fallback. A provider outage refers the case and never declines on score; a knockout found with the remaining data still declines.
  - **Terms version:** consent is captured against terms version `v3.2` (the prototype's), held as a constant in `@whitebank/core` until terms management exists.
  - **System actor:** automated steps are recorded with actor `SYSTEM`. A decision run through the retry endpoint is still a system step, with the requesting officer in `detail.requestedBy`.
  - **Simulator controls:** available to any signed-in staff role so the failure case can be demonstrated. They can be switched off with `SIMULATOR_CONTROLS_ENABLED=false`, and are documented as demo-only.
  - **Visibility:** all staff roles can read applications, because loan operations will need them for booking. Only loan officers create them. The applicant directory stays restricted as before.
- **Traceability:** Req 2.1, 2.2, 2.3, 3.1, 3.2, 3.3, 3.4, 5.4 (activity), 6.1, 6.2 (decision-rule tests); Eng. Standards 1, 3, 4, 7, 8, 9; PRD LND-INT-005, LND-INT-006, LND-INT-007, LND-PC-006, LND-DEC-002, LND-DEC-005, LND-DEC-006, LND-DEC-007, LND-WF-011.
