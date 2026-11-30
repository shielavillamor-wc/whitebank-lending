# Proposal

## Why

Engineering Standard 6 in the Program Mechanics ("Make outcomes clear") reads: "Provide understandable approval, referral, decline, and pending states, confirm consequential actions before execution, and display useful error messages." Today, every action on the case page runs on the first click. That includes approving a loan, declining it, recording the borrower's e-signature, booking it and paying it out. One mis-click can decline an applicant or move money. This is the last gap against the Program Mechanics found in the pre-submission check, and the design notes should be able to describe it as done.

## What Changes

- **A confirmation dialog** comes before each consequential action on the case page. It says what will happen, with the figures involved, and offers **Confirm** and **Cancel**. Cancel or Escape closes it and nothing is sent.
- **Actions that are confirmed:** they change the credit outcome, record a signature, or create an account and move money:
  - Submit recommendation (approve, counter-offer or decline);
  - Approver decision (approve, decline, return to officer);
  - Simulated offer acceptance and e-signature;
  - Submit booking for checker; Approve booking; Retry booking;
  - Retry decision (it writes a new decision record).
- **Actions that are not confirmed:**
  - "Request information" and "Simulate borrower upload": these gather information and change no outcome or money;
  - application capture: it has its own validated form, and submitting is the deliberate step;
  - the simulator toggles: demo controls, not lending actions.
- **Validation runs first.** The action forms check every field rule the API applies to them, showing a visible error next to the field and never opening the dialog:
  - the override reason: required when a counter-offer changes the requested terms, and refused when the terms are the requested ones. This uses the same `classifyOverride` rule from `packages/core` that the API uses;
  - the decline reason for a decline, the note for a return, and the second-approval tick.
  
  What stays with the API is the refusals only the server can decide: role, status, authority limit and maker-checker. Those come back after Confirm and are shown as returned.
- **The figures come from the data already on the page.** Nothing is computed in the browser, and a dialog shows only figures that exist at that point:
  - the recommendation's terms;
  - the application's requested terms;
  - the offer's net proceeds and the booking's destination, once they exist (approve and retry booking).
  
  The acceptance and submit-booking dialogs say what the step does without figures, because the offer and the booking don't exist yet when they open.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `backoffice`: adds a requirement that consequential case actions are confirmed before they are sent.

## Impact

- **Code:** `apps/backoffice` only:
  - a `ConfirmDialog` component built on the native `<dialog>` element (no new dependency);
  - pure message builders with Vitest tests;
  - the action panel wired to both;
  - the case page passes the application's requested terms, the offer and the booking to the panel;
  - the approver decision form checks its fields on the page.
- **API:** unchanged. The confirmation is a usability safeguard. The API stays the control: roles, maker-checker, authority limits and idempotency keys are enforced there regardless of what the UI does.
- **Tests:**
  - the existing Playwright flows confirm through the dialog;
  - new Playwright scenarios cover confirm, cancel and Escape, and check that invalid input opens no dialog;
  - Vitest covers the message builders.
- **Docs:** the README's staff UI section and demo script mention the confirmation.
- **Out of scope:** undo or reversal of a confirmed action; confirmation on API calls; typed-phrase confirmations.
- **Assumption:** the brief doesn't define "consequential". This change takes it to mean any action that changes the credit outcome, records a signature, writes a decision, or creates an account or payout.
- **Traceability:** Engineering Standard 6; Program Mechanics criterion "Working application and user experience"; Req 4.2 and Req 5.1 (the actions being confirmed).
