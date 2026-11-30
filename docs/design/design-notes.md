# WhiteBank Lending MVP: Product and Technical Design Notes

**Author:** Shiela Villamor, Product Engineer · **Date:** 30 November 2026 · **Repository:** `whitebank-lending` (this repo). How to run it: the README's "For reviewers" section.

<div class="title-end"></div>

## 1. Problem and scope

**Problem.** Banks stitch together origination, decisioning, documents, bureau connectors and core, with re-keying, slow turnaround and decisions made from scattered reports (PRD). WhiteBank wants a working slice it can trust with real lending decisions before committing to the full build.

**Intended users.** Staff only; borrowers use the WhiteBank apps (PRD personas).

| Role (seeded user) | What they do in this slice |
|---|---|
| Loan officer (Paolo Tan) | Captures applications, works referrals, requests information, recommends |
| Approver (Rina Aquino, ₱1,000,000, grades A–C) | Approves, declines or returns a recommendation within authority |
| Loan operations (Marco Bautista) | Records the borrower's acceptance and e-signature, submits the booking |
| Ops supervisor (Ella Reyes) | Checks and approves the booking (the checker) |
| Compliance (Diane Yu) | Reads everything, including decision records and replay; changes nothing |

**Chosen scope.** One personal loan product (`PL`: ₱20,000–₱500,000, 6–36 months) from capture to disbursement, as a responsive staff web app on the participant guide's stack (NestJS, PostgreSQL, Next.js, pnpm monorepo).

**Success criteria.**
- **F1:** Maria Santos, ₱150,000 over 24 months, is auto-approved at grade A and booked: 24 × ₱8,050.00, net proceeds ₱147,000.00.
- **F2:** Joel Reyes, ₱200,000 over 36 months, is referred, counter-offered at ₱120,000 over 36 months, approved by Rina, and booked through a lost core answer and a retry (section 2).
- **Failure cases:** a bureau outage refers instead of declining; a core timeout is retried with the same key and creates no second account.
- **Standards:** every Engineering Standard is met in the API and proved by tests. The suites are core 80, API unit 30, API e2e 206, backoffice Vitest 50 and Playwright 31, all run in CI.

**Assumptions** (where the brief is silent or conflicts):
- **Sign-in:** a shared demo password stands in for SSO and MFA (`LND-PLT-001`, `LND-NFR-009`); everything is synthetic.
- **A fourth role:** the PRD and prototype have a supervisor check bookings, so loan operations is split into maker and checker.
- **Schedules:** PRD P2 gives schedules to the core, and the challenge wants an exact schedule. The schedule is calculated inside the **simulated** core banking service, so both hold.
- **Scores:** the PRD quotes Maria 742 and Joel 612. The prototype's scorecard, which this build implements, gives **746** and **610** for the same inputs. Grades (A, C) and outcomes (approve, refer) are unchanged.
- **Override base:** an override is measured against the **requested** terms (owner decision).
- **Above authority:** an approval above the approver's limit is refused (403); there is no committee escalation (owner decision).
- **Deployment:** there is no dev environment (confirmed by the organisers on 2026-11-29). The same image runs as a hosted demo on Render's free plan (https://whitebank-lending.onrender.com), and reviewers can run it privately with one command, `docker compose up --build` (ADR 0001 amendments).

**Explicit deferrals against the PRD.**
- **Borrower channel:** no borrower app; acceptance, e-signature and the statement upload are SIMULATED staff steps (`LND-INT-001`, `LND-SS-*`, `LND-WF-007`, `LND-WF-009`).
- **Configuration:** no product configurator or rule editor; one product, rule set v4 in code (`LND-PC-*`, `LND-DEC-001`, `LND-DEC-003`, `LND-DEC-004`).
- **Workflow and other modules:** no SLA timers, assignment rules, credit committee or credit memo (`LND-WF-002`, `-003`, `-008`, `-010`); no document store or OCR, collateral, collections, reporting or notifications (`LND-DOC-*`, `LND-COL-*`, `LND-CLX-*`, `LND-RPT-*`, `LND-NTF-*`).
- **AI scoring:** an expert scorecard stands in for the AI model (`LND-AIS-004` cold-start mode); there is no model registry or monitoring (`LND-AIS-008`, `LND-AIS-009`).
- **Platform:** no multi-tenancy, SSO or MFA (`LND-PLT-001`, `LND-PLT-002`).

## 2. User journey: F2, a referred loan across four roles

Each step is a testable acceptance criterion; the named test proves it (API e2e in `apps/api/test/`, browser in `apps/backoffice/e2e/`).

| # | Who | Acceptance criterion | Proof |
|---|---|---|---|
| 1 | Paolo (officer) | **Given** Joel Reyes and consents, **when** Paolo captures ₱200,000 over 36 months, **then** the decision is `REFERRED`, score 610, grade C, reasons R01 (thin file) and R06 (score band) | `decisioning.e2e-spec.ts` "F2 thin-file referral" |
| 2 | Paolo | **When** he requests 3 months of bank statements and the SIMULATED upload runs, **then** the verified income is ₱54,800.00 and the case is `REFERRED` again | `review.e2e-spec.ts` "F2 upload sets the verified income" |
| 3 | Paolo | **When** he recommends a counter-offer of ₱120,000 over 36 months with reason O06, **then** it is priced at grade C (1.6% a month): interest ₱69,120.00, total ₱189,120.00, DTI after the loan 0.2054, override **above threshold**, status `PENDING_APPROVAL`. Without a reason it is refused (400) | `review.e2e-spec.ts` "F2 counter-offer", "Override without a reason" |
| 4 | Rina (approver) | **When** Rina approves and acknowledges the second approval, **then** the case is `APPROVED` with those terms. Paolo cannot approve (403); Rina without the acknowledgement gets 400; an amount above her limit gets 403 | `approval.e2e-spec.ts` "Rina approves the F2 counter-offer", "Recommender cannot approve…", "Amount above the approver's limit" |
| 5 | Marco (operations) | **When** he records the SIMULATED acceptance and e-signature, **then** the offer fixes fee ₱2,400, net proceeds ₱117,600.00 and an effective rate of 39.83%; **when** he submits the booking, two idempotency keys are issued | `offer.e2e-spec.ts` "F2 disclosure"; `booking.e2e-spec.ts` "Duplicate submission blocked" |
| 6 | Ella (supervisor) | **Given** the SIMULATED core is in `TIMEOUT_AFTER_CREATE`, **when** Ella approves, **then** the case is `BOOKING_FAILED` at attempt 1. Marco cannot check his own booking (403) | `booking.e2e-spec.ts` "Core created the account but the answer was lost", "Maker cannot check their own booking" |
| 7 | Marco | **When** the core is back and he retries, **then** the same key returns the existing account LN-2026-1202, the payout of ₱117,600.00 is made once, the case is `DISBURSED` at attempt 2, and the schedule is 35 × ₱5,253.33 plus a last row of ₱5,253.45 that reconciles to ₱189,120.00 | `booking.e2e-spec.ts` "F2 schedule absorbs the remainder"; Playwright "Lost core answer and retry" |
| 8 | Diane (compliance) | **When** she opens the case, **then** the decision record replays to the same result and the activity history lists every step with who, role, before and after status | `applications-read.e2e-spec.ts` "Replay reproduces the decision"; Playwright "F1 decision record and replay" |

## 3. System view

```mermaid
flowchart LR
  B["Browser<br/>(staff)"] -->|HTTPS, httpOnly session cookie| W["Backoffice<br/>Next.js 16<br/>Server Components + Server Actions"]
  W -->|"Bearer token<br/>(server to server only)"| A["Lending API<br/>NestJS 11<br/>global auth + role guards"]
  A --> S["Services<br/>CaseTransactions:<br/>row lock, maker-checker,<br/>authority, activity"]
  S --> C["packages/core<br/>pure: decide(), money,<br/>schedule, override rules"]
  S --> D[("PostgreSQL<br/>applications, decision_record,<br/>offers, bookings, accounts,<br/>case_activity (append-only)")]
  S --> P["Ports<br/>packages/contracts"]
  P --> X["SIMULATED services<br/>bureau · AML · statements ·<br/>e-signature · core banking · payouts<br/>failure toggles: OUTAGE, TIMEOUT,<br/>TIMEOUT_AFTER_CREATE"]
  X --> D
```

- **UI:** the browser never calls the API. Pages read through the Next.js server, and every change is a Server Action that forwards the token from an httpOnly cookie. The UI hides what a role can't do and confirms consequential actions, but it is never the control.
- **Backend:** NestJS with TypeORM. `CaseTransactions` gives every case action the same shape: lock the row, re-read the acting user, check status and rules, change state, write the activity entry, all in one transaction.
- **Simulated services:** each sits behind a port in `packages/contracts`, so a real provider would replace an adapter without touching the workflow. Each is labelled SIMULATED in records and UI and has failure modes switchable at runtime. The core and payouts keep their own tables, keyed by idempotency key.

## 4. Application lifecycle

**What each step writes** (every state change also writes a `case_activity` entry with who, role, action, before and after status):

| Step | Record created | Key property |
|---|---|---|
| Capture | `loan_application` | One open application per applicant and product (partial unique index) |
| Decision | `decision_record` | Full input, rule-set and scorecard versions, outcome; append-only; replayable |
| Recommendation, approval | `recommendation`, `approval_decision` | Priced terms, override level and reason; approver's terms are what gets offered |
| Acceptance | `loan_offer` | Disclosure figures and the SIMULATED signature envelope, fixed at signing |
| Submission | `booking` | Two unique idempotency keys and the payout destination, immutable |
| Booking | `loan_account`, `repayment_instalment` | Stored only if the core's schedule matches ADR 0002 row for row |
| Disbursement | payout on the `booking` | One payout per key |

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED: officer captures (consents, limits)
  SUBMITTED --> APPROVED: decide() approve
  SUBMITTED --> REFERRED: decide() refer, or bureau/AML down
  SUBMITTED --> DECLINED: decide() knockout or score below 600
  REFERRED --> INFO_REQUESTED: officer requests information
  INFO_REQUESTED --> REFERRED: SIMULATED upload + statement analysis
  REFERRED --> PENDING_APPROVAL: officer recommends
  PENDING_APPROVAL --> APPROVED: approver approves (authority, maker-checker)
  PENDING_APPROVAL --> DECLINED: approver declines
  PENDING_APPROVAL --> REFERRED: approver returns
  APPROVED --> DOCUMENTS_SIGNED: SIMULATED acceptance + e-signature
  DOCUMENTS_SIGNED --> BOOKING_PENDING_CHECK: operations submits (keys issued)
  BOOKING_PENDING_CHECK --> DISBURSED: supervisor approves, core and payout succeed
  BOOKING_PENDING_CHECK --> BOOKING_FAILED: core fails
  BOOKING_PENDING_CHECK --> BOOKED: account created, payout fails
  BOOKING_FAILED --> DISBURSED: retry, same keys
  BOOKED --> DISBURSED: retry, same payout key
  DECLINED --> [*]
  DISBURSED --> [*]
```

A case stays `SUBMITTED` only if the decision itself could not run; "Retry decision" then decides it once. Retries can also end in `BOOKED` or `BOOKING_FAILED` again.

## 5. Security boundaries

Two global guards run on every route: authentication, then roles. A route without `@Public()` or `@Roles(...)` refuses everyone (ADR 0003). The UI mirrors none of these as a control.

| Control | Where it is enforced | Proof |
|---|---|---|
| Role permissions | Global role guard, using the role **re-read from the database on every request**, not the token's claim; deactivated users get 401. Services re-check the acting user inside the lock | `auth.e2e-spec.ts`; "Role not allowed…" in each suite; "Approver changed while the decision waited" |
| Read rights | Same guard plus per-route roles: compliance reads everything; the ops supervisor cannot read the decision record; only the officer, approver and compliance can replay it | `applications-read.e2e-spec.ts`; Playwright "Decision record and replay follow read rights" |
| Status rules | Service, inside the transaction, after `SELECT … FOR UPDATE` on the application (409 with a readable detail) | "…outside pending approval", "Retry outside a failed booking" |
| Maker-checker on overrides | Review service, under the lock: the approver must differ from the recommending officer (403) | `approval.e2e-spec.ts` "Recommender cannot approve their own recommendation" |
| Maker-checker on booking | Booking service, under the lock: the checker must differ from the maker (403) | `booking.e2e-spec.ts` "Maker cannot check their own booking" |
| Authority limits | Review service, under the lock: `checkAuthority` in core checks amount ≤ limit and grade ∈ approvable grades (403); an above-threshold override also needs the second-approval acknowledgement (400) | `approval.e2e-spec.ts` "Amount above the approver's limit", "Grade outside…", "Above-threshold override without acknowledgement" |
| Simulator controls | Compliance may read but not change them (403); the whole API can be switched off with `SIMULATOR_CONTROLS_ENABLED=false` | `simulators.e2e-spec.ts` |

## 6. Three technical decisions

### 6.1 Exact money: bigint centavos and one documented rounding rule (ADR 0002)

- **Decision:** money is integer centavos everywhere (`bigint` in the database and domain, integer strings in JSON); rates are decimal strings computed with `decimal.js`. Add-on interest is rounded once, half-up to the centavo. Instalments are `floor(total ÷ n)` and row interest `floor(interest ÷ n)`, each with the remainder in the last row; principal = instalment − interest. The 2% fee is rounded half-up to the whole peso. Nothing else rounds.
- **Alternatives:** `numeric` columns with a decimal library throughout (exact, but every boundary needs care); JS `number` (inexact, rejected).
- **Rationale:** integers make "the schedule reconciles to principal plus interest" an equality, not a tolerance. Every booking asserts it, and the API refuses a core schedule that differs from the agreed one row for row, even if its totals match.
- **Trade-offs and risks:** clients must parse strings to `bigint` (one shared parser in core). Add-on interest understates the true cost, so the disclosure shows the effective rate (31.57% for F1, 39.83% for F2).
- **Reconsider if:** a product needs declining-balance (annuity) interest. R4 would be restated with per-period interest and the same last-row remainder rule.

### 6.2 Reproducible decisions: a pure, versioned function with immutable records (ADR 0004)

- **Decision:** `decide(input, ruleSet)` is pure: no clock, database, network or environment. The API gathers the applicant, product and SIMULATED bureau and AML results (or their unavailability), calls it, and stores the full input, rule set v4, scorecard PL-Score 3.2 and outcome in `decision_record`. The database rejects `UPDATE` and `DELETE` on it. Replay re-runs the same function on the stored input and must give a deep-equal result.
- **Alternatives:** a rules engine or decision service (configurable, but replay depends on its own versioning and the bank's tooling); logging decisions only (explains, but cannot reproduce).
- **Rationale:** reproducibility is a property of the code, not of operations; a test replays F1 and F2, and compliance can replay any case in the UI.
- **Trade-offs and risks:** rules change only by deploying a new version (v4 is never edited); the PRD's no-code rule editor is deferred. A provider outage refers rather than declines, and the outage itself is part of the stored input.
- **Reconsider if:** Credit Risk must edit rules without a deploy. Rule sets would move to versioned, signed-off data, and "never edit a used version" would apply to that data.

### 6.3 Exactly-once booking: keys issued at submission, retries reuse them

- **Decision:** on submission the API issues two uniquely constrained idempotency keys (core account, payout) and pins the payout destination. Approval and every retry run inside the case's locked transaction and reuse them: the SIMULATED core returns the existing account for a known key, and the payout is made once per key. A core failure gives `BOOKING_FAILED`, a payout failure `BOOKED`; both retry with the same keys.
- **Alternatives:** a transactional outbox with an async worker (the production shape, but more moving parts than the slice needs); relying on the provider's dedupe alone (the bank cannot prove it); keys made per attempt (breaks exactly-once after a lost answer).
- **Rationale:** the hard case is a core that creates the account but loses the answer. With the key fixed before the first attempt, the retry recovers that account instead of creating a second; API and browser tests prove it with the core's `TIMEOUT_AFTER_CREATE` mode.
- **Concurrency limitations** (Engineering Standard 5):
  - **Provider calls inside the lock:** a slow core or payout holds the case lock (up to the provider deadline), so other actions on that case wait.
  - **Connection-pool starvation:** a booking holds one connection while the simulator writes on another; with as many concurrent bookings as pool connections, a simulator can time out falsely (`BOOKING_FAILED`). The keys keep it exactly-once, and a retry completes it.
  - **Unused envelopes:** concurrent acceptances can leave an unused SIMULATED e-signature envelope.
  - **Extra bureau calls:** concurrent decision retries each call the bureau before the unique constraint settles the race; a real bureau would record extra hard inquiries.
  - **Settled races:** concurrent second applications, approver decisions and booking retries are settled by row locks and unique constraints, and a test covers each.
- **Reconsider if:** a real core or payout provider is connected. Move the calls to an outbox or job with the same keys, and take a per-application lock before calling out.

## 7. Limitations and next steps

**Known limitations.**
- **Simulated services:** all six external services are SIMULATED, with synthetic data, and there is no borrower channel: acceptance, signing and uploads are SIMULATED staff steps.
- **Sign-in:** a shared demo password instead of SSO and MFA; a JWT lives up to 8 hours (role changes still apply on the next request). On the Docker stack everyone shares one sign-in limit of 10 attempts a minute.
- **Hosting:** the hosted demo is a free-plan instance: it sleeps when idle, all reviewers share its data and simulator modes, and its database expires after Demo Day. The local Docker stack binds to 127.0.0.1 and turns the cookie's `Secure` flag off there only.
- **Product and workflow:** one product with a constant fee; information-request due dates are recorded, not enforced; simulator modes live in memory; a confirmed action can't be undone.

**Next most valuable improvements.**
1. **Outbox for core and payout calls,** with the same keys: provider time leaves the case lock, and pool starvation goes away.
2. **Real identity:** SSO and MFA (`LND-PLT-001`) behind the same deny-by-default guards.
3. **Configurable products and rule sets** under maker-checker, pinned per application (`LND-PC-005`, `LND-DEC-003`), so policy changes without a deploy and replay still works.

<div class="refs-start"></div>

## References

- **ADRs:** [0001 Monorepo and stack](../adr/0001-monorepo-and-stack.md), [0002 Money and rounding](../adr/0002-money-and-rounding.md), [0003 Deny-by-default authorization](../adr/0003-auth-deny-by-default.md), [0004 Decision engine](../adr/0004-decision-engine.md)
- **Specs:** [`openspec/specs/`](../../openspec/specs/) (current behaviour) and [`openspec/changes/archive/`](../../openspec/changes/archive/) (each change's proposal, design and tasks)
- **Pull requests:** #1 foundation, auth and seed · #2 capture and decisioning · #3 referral review and approval · #4 booking and disbursement · #5 staff UI · #6 reviewer Docker stack · #7 confirmation of consequential actions
- **Challenge inputs:** [challenge brief](../challenge-brief.md), [prototype notes](../reference/prototype-notes.md); the PRD and Program Mechanics are held by the owner
- **AI evidence:** [ai-evidence.md](ai-evidence.md)
