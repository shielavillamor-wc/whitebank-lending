# Design

## Context
- **The panel today:** the case page's action panel (`apps/backoffice/src/components/case/action-panel.tsx`) has four kinds of form:
  - `OneClick` forms posting a Server Action through `useActionState`: retry decision, simulated upload, simulated acceptance, submit, approve and retry booking;
  - `RequestInfoForm`, a native form;
  - `RecommendForm`, react-hook-form with Zod, calling the Server Action in a transition;
  - `ApprovalForm`, a native form. Only its second-approval checkbox is `required`. The decline reason and the return note are checked only by the API.
- **Data on the page:**
  - The case page loads the application (requested amount and tenor), the offer and the booking, but passes none of them to the panel.
  - The panel already receives the latest recommendation, whose terms include `amountCentavos` and `tenorMonths`.
  - The offer exists only after acceptance, and the booking only after submission.
- **The override rule:** `classifyOverride` (in `packages/core`, used by the API) compares a recommendation with the requested terms. Any change of amount or tenor is an override and needs an override reason. The requested terms are not an override and must not carry one.
- **The API is the control** (ADR 0003, AGENTS.md "Backend enforcement"). Nothing here moves a check out of the API.

## Goals / Non-Goals
- **Goals:**
  - one dialog pattern for every confirmed action;
  - accessible (focus management, Escape, a labelled dialog);
  - works at phone width;
  - testable by role and name;
  - the page catches every field rule of the confirmed forms before the dialog.
- **Non-Goals:** an undo window; changing any Server Action or API endpoint; confirming non-consequential actions (see the proposal); checking role, status, authority or maker-checker in the browser (they stay API-only).

## Decisions

### D1. Native `<dialog>` in a small `ConfirmDialog` component
- **Choice:** `apps/backoffice/src/components/ui/confirm-dialog.tsx` wraps `<dialog>`, opened with `showModal()`.
  - **Contents:** a title (`aria-labelledby`), a body with the effect, then two buttons labelled exactly **Cancel** and **Confirm**. The labels are fixed, so test locators never clash with the panel's own buttons (such as "Approve booking").
  - **Confirm** takes the action's tone: `danger` for declines, `primary` otherwise.
  - **Focus:** it starts on **Cancel**.
  - **Escape** fires the dialog's `cancel` event, which closes it and sends nothing.
  - **Width:** at most `calc(100vw - 32px)`, so it fits a phone.
- **Placement and buttons:**
  - The dialog renders as a sibling of the form, never inside it.
  - Both buttons are `type="button"`, and there is no `<form method="dialog">`.
  - So neither button can submit the action form by itself. Confirm closes the dialog first, then calls the `onConfirm` callback it was given.
- **Alternatives:**
  - shadcn/ui `AlertDialog`: adds Radix as a dependency for one component;
  - `window.confirm()`: can't be styled or tested well.
- **Why:** `showModal()` already gives the focus trap, the inert background and Escape, with no dependency.

### D2. Validate on the page, then confirm, then send
- **Visible errors only:** field errors appear in the page's own `FieldError` slots, never as browser validation bubbles, so they're observable and match the existing style. `RecommendForm` already has `noValidate`; `ApprovalForm` gains it and its checkbox loses `required`, because `requestSubmit()` would otherwise run the browser's own validation.
- **`OneClick`:**
  - the visible button becomes `type="button"` and opens the dialog;
  - **Confirm** calls `formRef.current.requestSubmit()`;
  - the existing `useActionState` path and the pending state are unchanged.
- **`ApprovalForm`:**
  - the visible button becomes `type="button"`;
  - on click, a small pure check `approvalFieldErrors(choice, above, form)` returns errors, which render under their fields:
    - Approve when above the threshold with the box unticked → "Tick to confirm your approval is the required second approval." (overrideAcknowledged);
    - Decline with no reason → "Pick a decline reason." (declineReason, the API's wording);
    - Return with a blank note → "Write a note for the officer." (note, the API's wording);
  - with no errors it opens the dialog, and **Confirm** calls `requestSubmit()`;
  - server field errors still render as before.
- **`RecommendForm`:**
  - the Zod schema gains the override rule, using `classifyOverride` with the requested terms (passed in, see D4):
    - a counter-offer whose terms differ, with no override reason → "This recommendation differs from the requested terms; pick an override reason." (the API's wording);
    - approve-as-requested, or a counter-offer equal to the requested terms, with a reason → "These are the requested terms, so there is no override to justify.";
  - `handleSubmit` runs the validation; on success it stores the values and opens the dialog;
  - **Confirm** runs the existing transition that calls `recommend`.
- **Result:** every field rule of the confirmed forms is caught before the dialog. Role, status, authority and maker-checker refusals still come back from the API after Confirm and are shown as returned (spec scenario "The API still decides after confirmation").

### D3. Messages from pure builders
- **Where:** `apps/backoffice/src/lib/confirm-messages.ts` exports one function per action. Each returns `{ title, body, tone }`.
- **Formatting:** amounts use the shared `formatPeso` (bigint centavos); there is no arithmetic.
- **Missing data:** if a figure is absent, its clause is dropped.
- **Messages:**

| Action | Title | Body (figures from) |
|---|---|---|
| Retry decision | Run the decision again? | Writes a new decision record with the current simulated bureau and AML results. |
| Recommend: approve as requested | Submit recommendation? | Recommends approving ₱X over N months as requested (application). Sends the case to an approver. |
| Recommend: counter-offer | Submit recommendation? | Recommends a counter-offer of ₱X over N months (form values), with override reason C. Sends the case to an approver. |
| Recommend: decline | Recommend decline? | Recommends declining for reason R. Sends the case to an approver. |
| Approver: approve | Approve this loan? | Approves ₱X over N months (latest recommendation). Adds "as the required second approval" when the override is above the threshold. |
| Approver: decline | Decline this application? | Declines for reason R. This can't be undone in the MVP. |
| Approver: return | Return to the officer? | Sends the case back to the officer with your note. |
| Simulated acceptance | Record acceptance and e-signature? | SIMULATED: records the borrower accepting and e-signing the agreement, disclosure statement and promissory note for the approved terms. No figures: the offer doesn't exist yet. |
| Submit booking | Submit booking for checker? | Issues the core and payout idempotency keys. A different user must approve it. No figures: the booking doesn't exist yet. |
| Approve booking | Approve booking? | Creates the loan account and pays ₱Y to D (SIMULATED). Y is the offer's net proceeds; D is the booking's destination. |
| Retry booking | Retry booking? | Retries the booking with the same keys (attempt N+1 from the booking): never a second account or payout. |

- **Why pure:** the builders get Vitest coverage, and the wording stays in one place, where the README and the video can match it.

### D4. Panel props
- **Change:** `ActionPanel` gains three props, all passed from the case page, which already loads them:
  - `requested: { amountCentavos: string; tenorMonths: number }` from the application;
  - `offer: Offer | null`;
  - `booking: Booking | null`.
- **Effect:** there are no extra API calls.

### D5. Tests
- **Playwright:**
  - a `confirm(page, title)` helper in `e2e/support.ts` waits for the dialog by its accessible name, then presses **Confirm**;
  - every existing flow that presses a confirmed action calls it;
  - one new test per spec scenario:
    - booking approval with its figures;
    - Cancel, then Escape, with a reload, an unchanged status and an unchanged activity count;
    - override approval wording;
    - invalid input opens no dialog: missing override reason, unticked second approval, decline with no reason;
    - Request information runs with no dialog;
    - the API still refuses after confirmation.
- **Vitest:**
  - each builder's title and body for the F1 and F2 figures;
  - a missing figure drops its clause;
  - decline uses the danger tone;
  - `approvalFieldErrors` for each case;
  - the recommendation override rule: differs without a reason, requested terms with a reason, a valid counter-offer.
- **Docker smoke spec:** unchanged. Its F1 path (capture, decision record, replay) presses no confirmed action.

## Risks / Trade-offs
- **One more click per action.** That's acceptable: it's what the standard asks for.
- **Client-side copies of the API's field rules can drift.** This is mitigated in three ways:
  - the override rule calls the same `classifyOverride` as the API;
  - the messages reuse the API's wording;
  - the API still validates everything, so a drift shows up as an API field error after Confirm, never as a wrong action.
- **`requestSubmit()` support:** all current browsers support it, and the browser tests use Chromium.
- **The existing browser tests must all confirm.** If one is missed, it fails visibly (the action never runs).
