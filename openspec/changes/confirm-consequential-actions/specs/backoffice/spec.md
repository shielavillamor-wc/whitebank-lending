## ADDED Requirements

### Requirement: Confirmation of consequential actions
Before sending a case action that changes the credit outcome, records a signature, writes a decision, or creates an account or payout, the case page SHALL show a dialog stating the effect, and send the action only on Confirm. Cancel or Escape SHALL send nothing. Missing or invalid fields SHALL show a visible error and open no dialog. Request information, simulated upload, capture and simulator toggles are not confirmed.

#### Scenario: Booking approval is confirmed with its figures
- **GIVEN** F1 is in `BOOKING_PENDING_CHECK`
- **WHEN** Ella presses "Approve booking"
- **THEN** a dialog titled "Approve booking?" says it creates the loan account and pays ₱147,000.00 to "Synthetic Savings ••4410" (SIMULATED), and after Ella presses "Confirm" the case shows "DISBURSED"

#### Scenario: Cancel sends nothing
- **GIVEN** F1 is in `BOOKING_PENDING_CHECK`
- **WHEN** Ella presses "Approve booking" and then "Cancel", and presses it again and then Escape
- **THEN** the dialog closes each time, and after a reload the case still shows "BOOKING_PENDING_CHECK" with no new activity entry

#### Scenario: Override approval is confirmed
- **GIVEN** F2 is `PENDING_APPROVAL` with a counter-offer of ₱120,000.00 over 36 months above the override threshold
- **WHEN** Rina ticks "I am the required second approval" and presses "Approve"
- **THEN** the dialog says she approves ₱120,000.00 over 36 months as the required second approval, and on "Confirm" the case shows "APPROVED"

#### Scenario: Invalid input opens no dialog
- **WHEN** Paolo submits a counter-offer of ₱120,000 over 36 months with no override reason, and Rina presses "Approve" on the above-threshold override without ticking "I am the required second approval", then chooses "Decline" with no decline reason
- **THEN** no dialog opens, the page shows "This recommendation differs from the requested terms; pick an override reason.", "Tick to confirm your approval is the required second approval." and "Pick a decline reason.", and the case does not change

#### Scenario: Unconfirmed actions run directly
- **WHEN** Paolo presses "Request information" with bank statements ticked on a `REFERRED` case
- **THEN** no dialog opens and the case shows "INFO_REQUESTED"

#### Scenario: The API still decides after confirmation
- **GIVEN** Paolo's case page is open on a `REFERRED` case and an administrator then changes Paolo's role to compliance
- **WHEN** Paolo confirms a recommendation
- **THEN** the panel shows "Your role (COMPLIANCE) is not permitted to perform this action." and the case stays "REFERRED"
