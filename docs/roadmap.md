# Roadmap and open items

Deadline: **Tue 1 Dec 2026, 12:00 noon (PH)**. See [challenge-brief.md](challenge-brief.md) for the deliverables.

## OpenSpec changes

| # | Change | Covers | Status |
|---|---|---|---|
| 1 | `foundation-auth-and-seed` | Schema, seed data, sign-in, deny-by-default roles, problem+json errors (Req 1.1, 1.2) | Merged (PR #1), archived |
| 2 | `application-capture-and-decisioning` | Capture, simulated bureau and AML with failure toggles, knockouts, scorecard, bands, reason codes, immutable decision records with replay, activity history, ADR 0004 (Req 2, 3, 5.4, 6.1, 6.2) | Merged (PR #2), archived |
| 3 | `referral-review-and-approval` | Request info, simulated upload and statement analysis, recommendation with override reasons, approver decision within authority, maker-checker (Req 4) | Merged (PR #3), archived |
| 4 | `booking-and-disbursement` | Simulated acceptance and e-signature, booking maker-checker, simulated core with a reconciled schedule, simulated payout, idempotency keys, failure and retry (Req 5, 6) | Merged (PR #4), archived |
| 5 | `backoffice-ui` | Next.js staff app for F1, F2 and the failure case; responsive; SIMULATED labels; Playwright tests | Merged (PR #5), archived |
| 6 | `reviewer-docker` | One-command Docker stack for reviewers (no dev environment exists); ADR 0001 amendment | Merged (PR #6), archived |
| 7 | `confirm-consequential-actions` | Confirmation dialogs before consequential actions (Engineering Standard 6) | Merged (PR #7), archived |
| 8 | `submission-docs` | Design notes and AI evidence (deliverables 2 and 3) | Merged (PR #8), archived |
| 9 | `render-demo` | Hosted demo on Render's free plan (`render.yaml`, one service for API and UI); ADR 0001 amendment 2 | PR open |

## Submission checklist

| Deliverable | Where | Status |
|---|---|---|
| 1. Working application and repo link | This repo; hosted demo at https://whitebank-lending.onrender.com, or `docker compose up --build` (README "For reviewers") | Done (hosted demo: change 9) |
| 2. Product and Technical Design Notes | [design/design-notes.md](design/design-notes.md) | Done (PR #8) |
| 3. AI-Assisted Development and Verification Evidence | [design/ai-evidence.md](design/ai-evidence.md) | Done (PR #8) |
| 4. Video walkthrough (≤10 minutes) | Recorded by the owner from the README demo script | **Owner** |
| Submission form | AI'm Ready Product Engineer Submission Form, all four outputs plus the repo link | **Owner** |

## Open items for the owner
- [x] **Dev environment:** none exists (confirmed 2026-11-29). Replaced by the reviewer Docker stack (change 6, ADR 0001 amendment).
- [x] **ADR sign-off:** ADRs 0002, 0003 and 0004 accepted 2026-11-28; the ADR 0002 amendment 2026-11-29; the ADR 0001 amendment at PR #6.
- [ ] **Reviewer access:** the GitHub repo is private. Before the deadline, make it public or add the WhiteBank and AI'm Ready reviewers, and check that every submitted link opens for them.
- [ ] **Video:** record F1, F2, a failure or retry case, and the decision record, loan account and history (README demo script), at most 10 minutes.
- [ ] **Submit** the form before 12:00 noon on 1 December, and don't change the submitted version afterwards.

## Technical follow-ups (after the challenge)
See the design notes, section 7: an outbox for core and payout calls, SSO and MFA, and configurable products and rule sets.
