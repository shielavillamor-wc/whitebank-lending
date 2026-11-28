# ADR 0004: Decision engine as a pure, versioned function

- Status: Accepted (owner sign-off 2026-11-28)
- Date: 2026-11-28

## Context
Req 3.1–3.4 and Engineering Standard 3 require every automated credit decision to be explainable and reproducible: the same inputs under the same rule-set version must give the same outcome, and a reviewer must be able to show that later. The decision has to survive changes to applicant data, provider behaviour (including outages) and future rule changes. Logic inside a Nest service would tie replay to the database, the clock and the providers.

## Decision
- The engine is one pure function, `decide(input, ruleSet)` in `@whitebank/core`. It has no I/O and no clock; the decision date is part of its input.
- Rule-set parameters (age limits, DTI and mismatch caps, bands, scorecard weights and version) live in a versioned registry, `RULE_SETS`. Rule set `v4` uses scorecard `PL-Score 3.2`.
- The API gathers data (applicant, product, simulated bureau and AML), builds the input, calls `decide`, and stores the result together with the full input in an immutable `decision_record`.
- Replay parses the stored input and calls the same function with the stored rule-set version, then compares the result with the stored one.

## Rules
- R1: `decide` is deterministic and side-effect free. It reads nothing outside its arguments: no `Date`, no environment, no database, no network.
- R2: Every decision record stores the complete serialized input (including provider responses or their unavailability, the applicant and product snapshots, the amount, tenor and decision date), the rule-set version and the scorecard version. Replaying it MUST give a result deep-equal to the stored one.
- R3: Decision records are append-only. The database rejects `UPDATE` and `DELETE` on `decision_record` (and on `case_activity`).
- R4: A rule-set version is never edited once used. A change in parameters or logic is a new version in `RULE_SETS`, and older versions stay available for replay.

## Reconsider if
Rules need to be edited by Credit Risk without a deploy (PRD rule-editor and maker-checker on rule sets). Rule sets would then move to versioned, signed-off data, and R4 would apply to the stored versions.
