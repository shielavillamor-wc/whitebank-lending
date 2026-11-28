# Prototype reference notes

Notes taken from the WhiteBank Lending Prototype (a front-end-only clickable app with fictional data). They are **reference input, not requirements**. When a note conflicts with an OpenSpec spec or an ADR, the spec or ADR wins. All names are fictional.

The decisioning rules (knockouts, scorecard, grades, bands, reason codes) are already specified in `openspec/changes/application-capture-and-decisioning/`. This file keeps what later changes need: review, approval, booking, the UI and the audit wording.

## Roles in the prototype

| Prototype role | Name | MVP role | Notes |
|---|---|---|---|
| Loan officer / credit analyst | Paolo Tan | `LOAN_OFFICER` | Reviews referrals, recommends |
| Approver | Rina Aquino | `APPROVER` | Authority ₱1,000,000, grades A–C |
| Loan operations | Marco Bautista | `LOAN_OPERATIONS` | Booking maker |
| Loan operations supervisor | Ella Reyes | `LOAN_OPS_SUPERVISOR` | Booking checker |
| Compliance / audit | Diane Yu | `COMPLIANCE` | Read-only on every screen |
| Branch officer, collections, credit risk, tenant admin | — | not in MVP | |

**Approval matrix:** L1 approvers up to ₱1,000,000 unsecured, grades A–C. L2 head of credit (Teodoro Lim) up to ₱3,000,000, grades A–D. L3 credit committee (quorum 3 of 5) above that. The MVP needs L1 only; anything above L1 authority is out of scope or shown as "route to committee".

**Maker-checker pairs:**
- Credit approval: loan officer recommends → approver decides.
- Override of ₱50,000 or more, or a changed decision: loan officer → approver as second approval.
- Booking and disbursement: loan operations → loan operations supervisor.
- A user can never check their own work: "You prepared this booking; a different user must approve it."

## Referral review (F2)

**Stages:** Draft → Submitted → Checks → Review ⇄ Info requested → Approval → Offer → Documentation → Booking → Pending checker → Disbursed. Side exits: Declined, Withdrawn, Booking failed.

**Transitions:**
- **Submit:** approve → Offer; refer → Review (assigned to an officer, SLA 8h); decline → Declined.
- **Review → Info requested** (officer "Request information"). Items: bank statements for the last 3 months, certificate of employment, latest income tax return. At least one item is required ("Pick at least one item to request."). Due in 3 or 5 days.
- **Info requested → Review** on simulated borrower upload. A bank statement analysis is added. In F2, Joel's verified salary becomes ₱54,800.
- **Review → Approval** (officer "Recommend decision": Counter-offer / Approve as requested / Decline, with amount, tenor, reason code and rationale). The amount is checked against product minimum and maximum.
- **Approval →** Offer (approve), Review ("Return to analyst"), Declined (decline), or committee (above authority).
- **Offer → Booking** on simulated borrower acceptance and e-signature. Offers expire after 5 days → Withdrawn.
- **Booking → Pending checker** (ops "Submit booking for checker") **→ Disbursed** (supervisor "Approve and book").
- **Booking failed → Disbursed** via "Retry booking" with the same idempotency key.
- **Withdraw** from any open stage before booking, by officer. "This cannot be reopened."

**Override rule:** the recommendation is an override when the decision changes (decline vs not decline) or the amount or tenor differs from the system recommendation. It is **above threshold** when the decision changed or |amount − recommended amount| ≥ ₱50,000. Above threshold needs the approver as second approval; below threshold only records a reason code.
- Approver sees "Override above threshold – Your approval is the required second approval." or "Override below threshold – Reason recorded; standard approval."

**System recommended amount:** min(requested, round(income × 3 / 10,000) × 10,000).

**Override reason codes:**
- Verified income supports a higher amount
- Strong deposit relationship
- Additional documents reduce risk
- Collateral or guarantor offered
- Policy exception approved by credit policy
- Risk higher than score suggests

**Approver decline reasons:** Insufficient verified income · Debt-to-income above policy · Unable to verify information.
**Withdraw reasons:** Customer request · Duplicate application · Customer unreachable.

**Authority check on approve:** amount > ₱1,000,000 or grade not in A–C → "Above your authority… Route it to credit committee instead."

**Credit memo template** (generated, editable):
```
Applicant: {name}, {age}, {employer}.
Request: {product} ₱X over N months.
Bureau: {provider}, {file}, {lines} trade line(s).
Relationship: customer since …
Score: {s} ({g}), PD x%.
Key factors: …
Referral: {trigger}.
Recommendation:
```

## Booking

**Pre-booking checklist.** "Submit booking for checker" stays disabled until all pass ("Complete every checklist item first"):
1. Approvals complete: an approved offer exists.
2. Documents signed: agreement, disclosure statement, promissory note.
3. KYC valid: refreshed within 12 months.
4. Disbursement account verified.

**Booking record:** `{ status: pending | booked | failed, maker, key: 'bk-{APP id}-{4 hex}', attempts, error }`.
- Duplicate submit: "Already submitted. Duplicate blocked."
- Checker modal: "Approve booking for {name}?" / "Creates the loan account in core for ₱X over N months and releases the funds."
- On success: loan number `LN-2026-{seq}`, disbursed to the borrower's savings account (masked `••1234`).
- Seeded failure: "Core banking timeout after 30s (POST /loans). No account was created." Retry text: "Retries reuse the same idempotency key, so a retry can never create a second account."

**Repayment:** flat add-on, `amount × (1/tenor + rate%/100)` per month, rate by grade (A 1.2, B 1.4, C 1.6, D 1.8, E 2.0 % per month). The prototype has no schedule table and no rounding rule; ours follows [ADR 0002](../adr/0002-money-and-rounding.md).

**Disclosure statement (Truth in Lending):** amount financed; processing fee 2% rounded to the peso; net proceeds = amount − fee; term; monthly amortisation; total of payments = monthly × tenor; finance charge = total − amount + fee; effective interest rate found by bisection on net proceeds, annualised as ((1+m)^12 − 1) × 100; late penalty "3% of amount due per month".

**Decision record fields shown:** decision_id, outcome, score, grade, probability_of_default, rule_set, model, config_version, inputs (amount, tenor, bureau), rule results, trigger, recorded_at. Caption: "Immutable. Every input, version and outcome is stored so the decision can be reproduced later."

## Audit and activity wording
An entry is `{ who, role, what, when }`, rendered as "**who** · what". Example strings:
- "Auto-approved: score 742 (A) in auto-approve band · rule set v4"
- "Referred: thin bureau file, score 612 in referral band · rule set v4"
- "Auto-declined: policy knockout (sanctions match). Not scored."
- "Assigned to Paolo Tan (consumer credit queue, round robin)"
- "Requested: Bank statements, 3 months (due In 3 days (28 Nov))"
- "Uploaded bank statements in the app" (who = borrower)
- "Bank statement analysis: average salary credit ₱X; recurring obligations ₱Y" (System)
- "Recommended counter-offer ₱120,000 / 36 months · override (above ₱50,000 threshold): {reason}"
- "Approved counter-offer ₱120,000 / 36 months within authority (override checked as second approver)"
- "Returned to analyst for more analysis"
- "Declined by approver: {reason}"
- "Accepted offer of ₱X, acknowledged the disclosure statement and e-signed"
- "Submitted booking for checker (idempotency key bk-…)"
- "Approved booking as checker (maker: Marco Bautista)"
- "Core created loan account LN-2026-xxxx; disbursed ₱X to … ••xxxx"
- "Booking failed: core banking timeout. Moved to booking exceptions."
- "Retried booking with the same idempotency key …"
- "Withdrew application: Customer request"
- "Revealed masked government ID"

## Failure simulation
- Bureau outage banner: "Credit bureau unavailable. New applications are routed to manual review instead of being declined." Engine trigger: "Credit bureau unavailable: routed to manual review".
- Fallbacks named per provider: bureau → manual review; AML → hold case; e-signature → wet signature at branch; core → "Queue and retry (idempotent)".
- Kill switch: "Sends every new application to manual review immediately." (Not in MVP scope.)

## Screens worth reusing for the backoffice
- **Work queue:** tabs My queue / Team queue / Unassigned. Columns: applicant, product + channel, amount + tenor, stage, reason, grade, SLA, owner.
- **Case detail**, the main screen:
  - **Header:** name, product · amount / tenor, masked government ID with "Reveal" (writes an audit entry), stage, SLA, "Decision record" button.
  - **Stage bar** across the top.
  - **Trigger banner:** auto-approved, referred or declined, with the reason.
  - **Left column:** decision summary (score, grade badge, 450–820 scale, PD, rule set, top reasons), policy rule results (✓ ✕ !), credit bureau, relationship, checks.
  - **Right column:** next action (depends on role and stage), documents, activity history timeline.
- **Approvals:** list waiting on the approver, with recommendation and an "Override · 2nd approval" pill.
- **Booking:** "Ready to book" and "Waiting for checker" lists, pre-booking checklist in the detail pane.
- **Booking exceptions:** applicant, error, idempotency key, attempts, "Retry booking".
- **Audit log:** When, Who, Role, Action, Target; read-only.
- Compliance sees every screen with a banner "Read-only access – Compliance can open every screen but cannot change anything."

## Visual design
- **Shell:** dark ink left sidebar with grouped navigation, light work area, dense tables, split panels (about 1.65fr / 1fr). Sidebar becomes a drawer below 860px.
- **Fonts:** Manrope (body and headings), JetBrains Mono (IDs, keys, numbers).
- **Colours:**
  - Ink: 900 `#1E1E29`, 800 `#2D2D3D`, 700 `#3B3B4E`
  - Slate: 600 `#52526A` (body text), 500 `#6E6E86` (muted), 050 `#F5F5F9` (page background)
  - Gold accent: 500 `#D88728`, 700 `#A5631A`, 050 `#FBF3E3`
  - Green: 700 `#2E7D5B`, 050 `#EAF6F0`
  - Red: 700 `#B23138`, 500 `#DB4A52`, 050 `#FCECED`
  - Blue: 700 `#435289`, 050 `#EEF1F9`
- **Grade badges:** A `#2E7D5B`, B `#4F8F63`, C `#BE7320`, D `#C4602F`, E `#B23138`.
- **Components:** cards with a white background and 14px radius; buttons with 12px radius; pills in ok, warn, bad, info and plain; segmented tabs; toasts at the top right; modals 560px wide with Cancel and Confirm.
