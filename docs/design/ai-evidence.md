# AI-Assisted Development and Verification Evidence

```mermaid
flowchart LR
  O1["Owner: request"] --> E["Claude: explore + propose<br/>(OpenSpec proposal, design, tasks)"]
  E --> V{"proposal-verifier agent"}
  V -- "REJECT / ESCALATE" --> D["Owner: decides open questions"] --> E
  V -- APPROVE --> A["Claude: apply<br/>(code + tests)"]
  A --> R["Claude: spec review +<br/>code-review agent"]
  R -- findings --> A
  R --> M["Owner: manual test,<br/>reads PR"] --> G["Owner: merges"]
```

## Task and context

I built a staff lending MVP with Claude Code. Every session in the repo loaded `AGENTS.md` (non-negotiables: backend enforcement, bigint money, immutable decisions, idempotency keys, simulated services only), the ADRs, the OpenSpec specs, the challenge brief and prototype notes. Each change was proposed as OpenSpec before any code.

## One reviewed output: idempotent booking

Claude wrote `BookingService.execute` (`apps/api/src/booking/booking.service.ts`, PR #4). Submission issues two unique idempotency keys (core account, payout) and pins the payout destination; approval and every retry reuse them. The simulated core returns the existing account for a known key, and the payout is made once per key.

## How it was verified

- API e2e tests: `booking.e2e-spec.ts` (lost core answer, duplicate submission, concurrent retries, maker-checker), `booking-bad-schedule.e2e-spec.ts`, `sim-booking.e2e-spec.ts`.
- The core's `TIMEOUT_AFTER_CREATE` mode creates the account but loses the answer; the retry recovers the same account.
- Playwright "Lost core answer and retry" drives it through the UI.
- Before coding, the verifier agent recalculated every schedule, fee and rate (PR #4).

## Corrections and risk checks

- The code-review agent found that a core schedule could sum correctly yet split rows differently, and that a storage error became an unrecorded 500. Fixed with tests, along with pinning the payout destination (`ebb0432`).
- The verifier escalated two rounding questions to me; my answers became the ADR 0002 amendment (`bf9814f`).
- The verifier rejected later plans too; for example, it found that confirmation dialogs would quote figures that did not exist yet (PR #7).

## AI assistance versus my decisions

Claude drafted proposals, code, tests and documents, and ran the reviews. I decided:

- accepting ADRs 0002–0004 and amending 0002 (whole-peso fee, row split);
- overrides measured against requested terms; approvals above authority refused, not escalated;
- a simulated acceptance and e-signature step;
- one-command Docker for reviewers;
- fixing, not documenting, the missing confirmation step;
- merging every PR after reading it.

I am accountable for all of it.

## Tools and limits of this evidence

- **Tools:** Claude Code only (Claude Opus 5.5, per the commit trailers), with its subagents; no other AI tool.
- **Limit:** the same model wrote the code and its tests. Independent verifier and reviewer agents, CI, and my manual tests reduce that risk; they don't remove it.
- **Limit:** subagent outputs aren't stored. Claims about them rest on the PR descriptions written at the time.

## Evidence

| Claim | Where |
|---|---|
| Booking code | `apps/api/src/booking/booking.service.ts`, PR #4 |
| Review fixes | `ebb0432` |
| ADR amendment | `bf9814f`, [ADR 0002](../adr/0002-money-and-rounding.md) |
| Tests | `apps/api/test/booking*.e2e-spec.ts`, `apps/backoffice/e2e/booking.spec.ts` |
| Workflow | [AGENTS.md](../../AGENTS.md), [`openspec/changes/archive/`](../../openspec/changes/archive/) |
