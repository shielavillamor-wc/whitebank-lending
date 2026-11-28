---
name: wb-code-review
description: Project-specific code review of the current diff against AGENTS.md conventions, ADR rules and the challenge's engineering standards. Run after spec-review is clean.
---
Review `git diff main...HEAD` plus uncommitted changes. For each finding give file:line, the rule broken and a fix.

Check:
- **Placement:** code is in the path AGENTS.md assigns (simulators in `apps/api/src/simulators/`, ports in `packages/contracts`, pure domain in `packages/core`).
- **ADRs:** every rule R# in `docs/adr/*.md` holds.
- **Security:** each state-changing endpoint has a role guard; maker-checker (actor ≠ preparer) and authority limits are enforced server-side; no secrets committed.
- **Money:** no `number` arithmetic on amounts; centavos as `bigint`; schedule totals reconcile.
- **Idempotency/consistency:** booking and disbursement are idempotent; multi-row state changes run in one DB transaction.
- **Errors:** API errors use RFC 9457 problem+json with a human-readable `detail`.
- **Tests:** success, invalid-input and unauthorized cases exist and assert behaviour, not implementation.
- **Simulation boundary:** no real provider calls; simulated outputs are labelled.
Finish with `CLEAN` or a ranked list of findings.
