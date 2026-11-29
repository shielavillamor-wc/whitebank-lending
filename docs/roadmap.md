# Roadmap and open items

Deadline: **Tue 1 Dec 2026, 12:00 noon (PH)**. See [challenge-brief.md](challenge-brief.md) for the deliverables.

## OpenSpec changes

| # | Change | Covers | Status |
|---|---|---|---|
| 1 | `foundation-auth-and-seed` | Schema, seed data, sign-in, deny-by-default roles, problem+json errors (Req 1.1, 1.2) | Merged (PR #1), archived |
| 2 | `application-capture-and-decisioning` | Application capture, simulated bureau and AML with failure toggles, knockouts, scorecard, bands, reason codes, immutable decision records with replay, activity history, ADR 0004 (Req 2, 3, 5.4, 6.1, 6.2) | Applied, reviewed, archived; PR open |
| 3 | `referral-review-and-approval` | Request info, simulated upload and statement analysis, officer recommendation with override reason codes, approver decision within authority, maker-checker (Req 4) | Applied, reviewed, archived; PR open |
| 4 | `booking-and-disbursement` | Simulated offer acceptance and e-signature, booking maker-checker, simulated core with a reconciled schedule, simulated payout, idempotent keys, failure and retry (Req 5, 6) | Applied, reviewed, archived; PR open |
| 5 | `backoffice-ui` | Next.js staff app for F1, F2 and the failure case; responsive; SIMULATED labels; Playwright tests | Applied, reviewed, archived; PR open |
| 6 | Submission | Reviewer run instructions (no dev environment exists), design notes, AI evidence, video | Not started |

**Priority:** get F1 and F2 working end to end before polishing anything.

## Open items for the owner
- [x] **Dev environment:** the organisers confirmed (2026-11-29) that there is **no dev environment**. The "working deployment in the dev environment" deliverable is replaced by how reviewers run the app (to decide: see the submission change).
- [x] **ADR sign-off:** [ADR 0002](adr/0002-money-and-rounding.md) and [ADR 0003](adr/0003-auth-deny-by-default.md) accepted 2026-11-28. ADR 0004 accepted 2026-11-28.
- [ ] **Reviewer access:** the GitHub repo is private. Before the deadline, make it public or add the WhiteBank and AI'm Ready reviewers.
- [ ] **Manual test:** run the manual test step for each change before its PR is merged.

## Technical follow-ups
- **Rate limit behind a proxy:** sign-in is limited to 10 attempts per minute per IP. If the dev environment puts the API behind a reverse proxy, set Express `trust proxy`, or every user will share one limit.
- **Append-only activity log:** the DB triggers that block `UPDATE` and `DELETE` on `case_activity` and `decision_record` are in change 2, task 2.1.
