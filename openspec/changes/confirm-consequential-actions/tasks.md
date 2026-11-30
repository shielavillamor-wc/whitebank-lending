# Tasks

## 1. Dialog, messages and field checks

- [ ] 1.1 Add `src/lib/confirm-messages.ts` with one builder per confirmed action (design D3), and Vitest cases: the F1 booking-approval and F2 override-approval wording with their figures, a missing figure drops its clause, and decline uses the danger tone. Verify with `pnpm --filter @whitebank/backoffice test`
- [ ] 1.2 Add `approvalFieldErrors` and the recommendation override rule using `classifyOverride` (design D2), with Vitest cases for each error and for valid input. Verify with `pnpm --filter @whitebank/backoffice test`
- [ ] 1.3 Add `src/components/ui/confirm-dialog.tsx` on the native `<dialog>` (design D1): rendered as a sibling of the form, `type="button"` Cancel and Confirm, labelled title, initial focus on Cancel, Escape and Cancel send nothing, phone width. Verify with `tsc --noEmit` and by hand at 375 px

## 2. Wire the panel

- [ ] 2.1 Pass `requested`, `offer` and `booking` from the case page to `ActionPanel` (design D4). Wire `OneClick`, `ApprovalForm` and `RecommendForm` as validate, then confirm, then send (design D2), with visible field errors. Leave request information and simulated upload unconfirmed. Verify with `pnpm build`
- [ ] 2.2 Update the Playwright flows to confirm through the dialog (a `confirm` helper in `e2e/support.ts`), and add tests for the scenarios "Booking approval is confirmed with its figures", "Cancel sends nothing", "Override approval is confirmed", "Invalid input opens no dialog", "Unconfirmed actions run directly" and "The API still decides after confirmation". Verify with `pnpm build && pnpm test:ui`

## 3. Docs

- [ ] 3.1 Mention the confirmation in the README's staff UI section and demo script. Verify that `pnpm test` passes

## Workflow follow-up
- Manual check on the Docker stack (`docker compose up --build`): one confirm, one cancel. Then run `/spec-review` and `/wb-code-review`, archive, and open the PR.
