# Design

## Context
- **What the rules ask for:** the Program Mechanics define the sections of both documents and their length limits (see the proposal).
- **Sources the documents draw on, all in the repo:**
  - the archived OpenSpec changes and the current specs;
  - ADRs 0001–0004;
  - `docs/challenge-brief.md` and `docs/reference/prototype-notes.md`;
  - the README walkthroughs;
  - the test suites;
  - the PR descriptions (#1–#7) and the commit history.
- **The PRD:** it is read through the owner's link. Its `LND-*` IDs appear in the notes; its contents are not copied.
- **Reviewers:** they read the Markdown on GitHub, which renders Mermaid diagrams.

## Goals / Non-Goals
- **Goals:**
  - every required section is present, in the required order;
  - every figure, status and rule matches the code and tests;
  - every claim is traceable;
  - the documents fit their limits.
- **Non-Goals:**
  - restating the specs or the README (link to them instead);
  - an architecture report;
  - visual polish, which is not scored.

## Decisions

### D1. Format: Markdown with Mermaid
- **What:** both documents are GitHub Markdown, with Mermaid for the diagrams. GitHub renders them, and the source can be diffed.
- **Structure of the notes:** a title block (title, author line, date, repo link) that doesn't count toward the page limit, then the seven sections, then a "References" list (ADRs, specs, PRs) that doesn't count either.

### D2. Design notes: content plan
1. **Problem and scope** (about ¾ page):
   - the problem from the PRD and the Mechanics' "Your Mission";
   - the users (loan officer, approver, loan operations, ops supervisor, compliance);
   - the chosen slice, with success criteria (F1, F2, the failure cases, the scored standards);
   - the assumptions: the shared demo password instead of SSO/MFA, the fourth role, schedules owned by the simulated core, and the 746/610 versus 742/612 scores;
   - the explicit deferrals, with PRD IDs where they exist.
2. **User journey** (about ¾ page): F2 across Paolo, Rina, Marco and Ella. Each step has a testable acceptance criterion in GIVEN/WHEN/THEN shorthand, with the figures (₱120,000/36, ₱189,120.00, ₱117,600.00, LN-2026-1202) and the spec or test that proves it.
3. **System view** (about ½ page, one Mermaid flowchart):
   - the browser, then the Next.js backoffice (Server Actions, httpOnly cookie), then the NestJS API (guards, services, `CaseTransactions`), then PostgreSQL;
   - the pure decision engine in `packages/core`;
   - the six SIMULATED services behind ports in `packages/contracts`, with their failure toggles;
   - the reviewer Docker stack.
4. **Application lifecycle** (about 1 page):
   - a Mermaid `stateDiagram-v2` of the statuses, taken from `packages/core` and the specs, not from memory;
   - a short table of what each step writes: decision record, recommendation, approval decision, offer, booking with its keys, loan account and schedule, payout, activity entry.
5. **Security boundaries** (about ¾ page), a table with one row per control and where it is enforced:
   - roles (guard plus service, re-read per request);
   - maker-checker (override and booking: actor ≠ preparer, checked inside the locked transaction);
   - authority limits (service, 403);
   - read rights;
   - and, separately, what the UI only mirrors.
6. **Three technical decisions** (about 1½ pages), each with alternatives, rationale, trade-offs, risks and what would cause reconsideration:
   - **D-a Exact money:** bigint centavos and add-on interest with the ADR 0002 rounding and row split (alternatives: decimal columns, float);
   - **D-b Reproducible decisions:** a pure, versioned decision function with immutable records and replay (ADR 0004; alternatives: a rules engine, decisions only in logs);
   - **D-c Exactly-once booking:** two idempotency keys issued at submission with unique constraints, a row-for-row schedule check, and retry reusing the keys (alternatives: a transactional outbox, provider-side dedupe only).

   The **concurrency limitations** (Engineering Standard 5) go under D-c, collected from the Risks sections of every archived design:
   - **Provider calls inside the lock:** the core and payout calls run inside the case's locked transaction, so a slow provider holds the case lock and other actions on that case wait.
   - **Connection-pool starvation:** the booking transaction holds one connection while a simulator writes on another. Under load the pool can run dry, which shows up as a false timeout and `BOOKING_FAILED`. Exactly-once still holds through the keys (booking-and-disbursement design).
   - **Unused envelopes:** concurrent acceptances can leave an unused simulated e-signature envelope.
   - **Extra bureau calls:** concurrent decision retries each call the bureau before the unique constraint settles the race, so a real bureau would record extra hard inquiries (application-capture-and-decisioning design).
   - **Second requests:** concurrent second applications, approver decisions and booking retries are settled by locks and unique constraints, and the tests cover each.
7. **Limitations and next steps** (about ½ page): the honest list (simulated services, demo sign-in, a shared sign-in limit behind the web container, no hosting or TLS, one product, the fee as a constant, no undo, no borrower channel), then the next three most valuable improvements.

### D3. AI evidence: structure
- **The diagram:** one Mermaid flowchart of the workflow actually used:

  owner request → explore → propose (OpenSpec) → proposal-verifier agent (REJECT/ESCALATE loop) → owner decisions → apply → spec-review → code review → manual test → owner merges.

  Each step is marked as AI or owner.
- **The prose (≤500 words), under the six required points:**
  1. **Task and context:** the brief, AGENTS.md, the ADRs, the OpenSpec specs, the prototype notes.
  2. **Output, shown concretely:** the idempotent booking execution Claude wrote: `BookingService.execute` in `apps/api/src/booking/booking.service.ts`, where a retry reuses the two keys issued at submission, the simulated core returns the existing account for a known key, and the payout is made once. It links to the code and to PR #4.
  3. **Verification:**
     - the API e2e tests (`booking.e2e-spec.ts`, `booking-bad-schedule.e2e-spec.ts`, `sim-booking.e2e-spec.ts`);
     - the `TIMEOUT_AFTER_CREATE` retry;
     - the Playwright test "Lost core answer and retry";
     - the proposal verifier recalculating the figures. The source is PR #4's description, which records it; the verifier's own output is not stored in the repo.
  4. **Corrections:**
     - the code review found a core schedule that summed correctly but differed row by row, and a storage error that surfaced as an unrecorded 500. Both were fixed, together with pinning the payout destination at submission, in commit `ebb0432` (PR #4);
     - the verifier escalated two rounding questions, which became the owner's ADR 0002 amendment. Sources: commit `bf9814f` and PR #4's description.
  5. **AI versus owner:** a short list of the owner's decisions:
     - the ADR acceptances;
     - the override base;
     - 403 above the approval authority;
     - the fee rounding;
     - the simulated e-sign step;
     - the Docker deployment;
     - fixing the confirmation gap;
     - merging every PR.
  6. **Tools and limits:**
     - Claude Code is the only AI tool, using its subagents;
     - the same AI wrote the code and its tests, which is mitigated by independent verifier and reviewer agents and by the owner's review and manual tests;
     - the evidence comes from repo history and PR descriptions, not a screen recording. The subagents' raw outputs are not stored, so claims about them rest on the PR descriptions written at the time.
- **The evidence links:** a table of bare links and IDs (claim → commit, PR or test). It counts toward the 500 words.

### D4. Checks before the PR
- **Facts:** every figure, status, file path and test name in both documents is checked against the repo.
  - A small script in the scratchpad extracts the code paths and test names and confirms each exists.
  - Figures are checked by hand against the specs and test outputs.
- **PR numbers:** the mapping of PRs #1–#7 to changes is checked with `git log --merges`.
- **Word count:** the AI evidence, with only the Mermaid block removed, is counted with `wc -w` and must be at most 500.
- **Page count:**
  - **Render:** the design notes are converted to HTML with `marked`, and the diagrams with `mermaid` (pinned versions loaded from the jsDelivr CDN into a scratchpad page; nothing is added to the repo). Headless Chrome prints the page to A4 through Playwright.
  - **Print style:** 20 mm margins, an 11 pt body and 9 pt tables.
  - **Page breaks:** the print CSS forces a break after the title block and before "References", so neither shares a page with the body.
  - **Counting:** a marker element at the start and end of the body gives the first and last body pages. The count of pages from first to last must be 4–6.
- **Results:** the word count and page count go in the PR description.
- **Rendering:** both files must render on GitHub, and the Mermaid syntax must parse in the same render.

## Risks / Trade-offs
- **Drift between the notes and the code:** mitigated by the D4 fact check and by linking to specs rather than restating them.
- **Page count depends on the renderer:** recorded as an assumption, and checked with one fixed renderer.
- **Statements in the owner's name:** the AI evidence states the owner's decisions and accountability, so the owner must confirm it before the PR is opened (proposal, "Owner review"; task 3.3).
