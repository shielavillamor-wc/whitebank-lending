# Challenge brief (summary)

A summary of the AI'm Ready Product Engineer Challenge inputs this repo is built against. The rules that bind the code are in [AGENTS.md](../AGENTS.md) and [docs/adr/](adr/); this file records what the challenge asks for, so later changes and the submission package can be checked against it.

## Source documents
These are read-only reference inputs. They are not in the repo; the owner holds the links.

| Document | What it gives us |
|---|---|
| Program Mechanics (Google Doc) | Deadline, deliverables, scoring, rules on AI use and data |
| WhiteBank Lending PRD v0.1 | Product requirements (`LND-*` IDs), principles such as P2 "core owns schedules" |
| Participant guide ("Workflow Port Kit") | Required stack and the OpenSpec agent workflow |
| WhiteBank Lending Prototype | Front-end-only clickable prototype with business rules, seeded cases and UI. Notes in [reference/prototype-notes.md](reference/prototype-notes.md) |

## Dates
- **Submission deadline:** Tue 1 Dec 2026, 12:00 noon (PH).
- **Demo Day:** 11 Dec 2026.

## Scope
A **web-only** staff MVP for **one personal loan**: application → automated decision → referral review → approval → booking. No customer app, no mobile app. The UI must be **responsive**.

Challenge requirement areas (cited as "Req x.y" in OpenSpec proposals):
- **1. Staff access:** 3+ seeded roles; permissions enforced in the backend.
- **2. Application capture.**
- **3. Automated decision:** knockouts, scorecard, bands, reason codes, decision records that can be replayed.
- **4. Referral review and approval:** authority limits, maker-checker, overrides with reasons.
- **5. Booking:** simulated core, exact money, repayment schedule that reconciles, idempotent booking and disbursement, activity history.
- **6. Failure and retry:** at least one failure case shown working, with retry.

## Demo flows
- **F1, auto-approve:** Maria Santos, ₱150,000 / 24 months, grade A, approved automatically, then booked.
- **F2, referral:** Joel Reyes, ₱200,000 / 36 months, thin bureau file, referred. Paolo Tan (officer) requests bank statements, then recommends a counter-offer of ₱120,000 / 36 months as an override with a reason code. Rina Aquino (approver, ₱1M authority) approves. Marco Bautista (loan operations) submits the booking and Ella Reyes (ops supervisor) checks it.
- **Failure case:** a bureau outage routes the case to manual review instead of declining it, and a core banking timeout on booking is retried with the same idempotency key without creating a second account.

## Deliverables
1. The app **deployed to the challenge dev environment**, plus the GitHub repo link. A working deployment is part of the "Submission quality and consistency" score. **Update 2026-11-29:** the organisers confirmed there is no dev environment, so reviewers will run the app from the repository (instructions in the README).
2. **Design notes**, 4–6 pages.
3. **AI evidence**, at most 500 words plus a diagram.
4. **Video**, at most 10 minutes, showing F1, F2, a failure case, and the decision record, loan account and history.

The working app and correctness with tests carry most of the score (30 of 50 points).

## Rules
- Claude is the only permitted AI tool.
- Synthetic data only. No real provider APIs, sandboxes or trials.
- The WhiteBank and AI'm Ready reviewers need access to every submitted link before the deadline.
- Access issues and submission issues go to the challenge contact address given in the Program Mechanics doc.

## Decisions where the inputs conflict or are silent
- **Who calculates the repayment schedule:** PRD P2 says core banking owns schedules, but the challenge asks for an exact schedule. The schedule is calculated inside the **simulated core banking service**, which satisfies both.
- **Interest and rounding:** the prototype uses flat add-on interest with no rounding rule. The rule is set in [ADR 0002](adr/0002-money-and-rounding.md).
- **Booking checker:** the PRD and prototype have a loan operations supervisor check bookings, so a fourth staff role is seeded.
- **Sign-in:** a shared demo password stands in for the PRD's SSO and MFA (LND-PLT-001).
- **Scores:** the PRD quotes Maria 742 and Joel 612. The prototype's scorecard gives 746 and 610 for the same inputs. Grades and outcomes are unchanged. The design notes must explain this.
