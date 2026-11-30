# backoffice Specification

## Purpose

The staff web UI for WhiteBank Lending: sign-in, role-aware work queues, application capture, the case view with the decision record and history, the next actions each role can take, booking with failure handling, the loan account, and the demo simulator controls. It calls the API for every decision and enforces nothing on its own.

## Requirements

### Requirement: Sign-in and session
The backoffice SHALL sign staff in through its own server, forwarding the client address recorded by a configured trusted proxy (never a browser-supplied header) so the API can limit sign-ins per person, keep the API token only in an httpOnly cookie, and redirect any unauthenticated page visit to the sign-in page. Signing out clears the session.

#### Scenario: Successful sign-in
- **WHEN** `paolo.tan` signs in with the demo password
- **THEN** the work queue opens showing "Paolo Tan" and "Loan officer", the session cookie is httpOnly, and no token is readable from page script or browser storage

#### Scenario: Wrong password
- **WHEN** a user signs in with a wrong password
- **THEN** the sign-in page shows "Invalid username or password" and no session is created

#### Scenario: Sign-in rate limit shown
- **GIVEN** the API's sign-in limit for this client is used up
- **WHEN** a user signs in
- **THEN** the sign-in page shows "Too many sign-in attempts. Wait a minute and try again."

#### Scenario: Client-supplied forwarded address is not trusted
- **GIVEN** no trusted proxy is configured (`TRUSTED_PROXY_HOPS` 0), or one trusted proxy appended the real address
- **WHEN** a browser sends its own `X-Forwarded-For: 198.51.100.7` with a sign-in
- **THEN** the backoffice forwards no address in the first case, and only the proxy-recorded rightmost address in the second, never `198.51.100.7` as supplied by the browser

#### Scenario: Unauthenticated visit
- **WHEN** a visitor without a session opens a case page
- **THEN** they are redirected to the sign-in page

#### Scenario: Sign-out
- **WHEN** a signed-in user signs out
- **THEN** the session cookie is cleared and opening the work queue redirects to sign-in

### Requirement: Role-aware navigation
The shell SHALL show navigation for the signed-in role only, a notice that external services are SIMULATED, and, for compliance, a read-only banner with no action controls. The layout MUST remain usable at 375 px wide, with the sidebar collapsed into a menu.

#### Scenario: Officer navigation
- **WHEN** `paolo.tan` is signed in
- **THEN** the navigation offers "Work queue", "Applications", "New application" and "Simulators", and `marco.bautista` sees no "New application"

#### Scenario: Compliance is read-only
- **WHEN** `diane.yu` opens any case
- **THEN** the banner "Read-only access – Compliance can open every screen but cannot change anything." is shown, no action panel is offered, and the simulators page shows modes without controls

#### Scenario: Small screen
- **WHEN** the work queue and a case are opened at 375 × 812
- **THEN** the sidebar is hidden behind a menu button, the content has no horizontal page scroll, and the case sections stack in one column

### Requirement: Work queue
The work queue SHALL list the cases waiting on the signed-in role (officer: `REFERRED`, `INFO_REQUESTED`, `APPROVED`; approver: `PENDING_APPROVAL`; loan operations: `APPROVED`, `DOCUMENTS_SIGNED`, `BOOKING_FAILED`, `BOOKED`; supervisor: `BOOKING_PENDING_CHECK`; compliance: all), each with reference, applicant, amount and tenor, status, grade and reason codes, linking to the case. An applications page lists all cases with a status filter.

#### Scenario: Queue per role
- **GIVEN** F2 is referred and an F1 booking awaits its check
- **WHEN** `paolo.tan` and then `ella.reyes` open the work queue
- **THEN** Paolo sees Joel Reyes' case with "REFERRED" and reason codes R01 and R06, and Ella sees Maria Santos' case with "BOOKING_PENDING_CHECK"

#### Scenario: Filter all applications
- **WHEN** a user filters the applications list by "DISBURSED"
- **THEN** only disbursed cases are listed

### Requirement: Application capture
Loan officers SHALL capture an application by choosing an applicant, entering the amount in pesos, the tenor and the three consents. The form checks the product limits and required consents before sending, converts pesos to integer centavos without floating point, and then shows the case with its automated outcome. API errors are shown on the form.

#### Scenario: Capture F1
- **WHEN** Paolo captures Maria Santos for ₱150,000.00 over 24 months with all consents
- **THEN** the case opens showing "APPROVED", grade A, the reference, and the same score the API's decision record holds

#### Scenario: Invalid input is caught before sending
- **WHEN** Paolo enters ₱10,000, a tenor of 48 months, or leaves a consent unticked
- **THEN** the form shows "Amount must be between ₱20,000.00 and ₱500,000.00.", "Tenor must be 6 to 36 months." or that the consent is required, and no application is created

#### Scenario: API error shown on the form
- **GIVEN** Maria Santos already has an open application
- **WHEN** Paolo captures another one for her
- **THEN** the form shows the API's detail "Maria Santos already has an open Personal Loan application (APP-nnnn)."

### Requirement: Case view
The case page SHALL show the header (reference, applicant, product, amount and tenor, status), a stage bar, the outcome banner, the decision record (score, grade, PD, rule results, reason codes with staff wording, rule-set and scorecard versions), the review history, the offer with disclosure figures, the booking, and the activity timeline with actor, role, statuses and time. Simulated inputs and steps are labelled SIMULATED.

#### Scenario: F1 decision record and replay
- **WHEN** an officer opens the F1 case and presses "Replay decision"
- **THEN** the decision record shows the score, grade A and PD the API holds, all seven rule results passing, rule set v4 and PL-Score 3.2, and the replay result reads "Replay matches the stored decision"

#### Scenario: Decision record and replay follow read rights
- **WHEN** `marco.bautista` and `ella.reyes` open the F1 case
- **THEN** Marco sees the decision record without a "Replay decision" button, and Ella sees the case without the decision record and with a note that her role cannot view it

#### Scenario: Simulated labels and timeline
- **WHEN** Paolo opens the F2 case after its simulated upload
- **THEN** the bureau and AML inputs carry a SIMULATED label, and the timeline shows "Borrower (SIMULATED)" for the upload step with its status change

### Requirement: Next action panel
The case page SHALL offer only the actions the signed-in role may take in the case's current status, each calling the matching API endpoint: request information, simulated upload, recommend, approve/decline/return, simulated acceptance, submit booking, approve booking and retry booking. After an action the case refreshes; a failed action shows the API's detail.

#### Scenario: F2 referral to approval in the UI
- **WHEN** Paolo requests bank statements, runs the simulated upload and recommends a counter-offer of ₱120,000 over 36 months with reason O06, and Rina opens the case
- **THEN** Rina sees the recommendation marked "Override above threshold", must tick "I am the required second approval" to approve, and after approving the case shows "APPROVED" with total repayable ₱189,120.00

#### Scenario: Actions follow role and status
- **WHEN** `rina.aquino` opens a `REFERRED` case and `marco.bautista` opens a `BOOKING_PENDING_CHECK` case
- **THEN** neither sees any action, while Paolo sees "Request information" and "Recommend" on the referred case and Ella sees "Approve booking" on the pending one

#### Scenario: Refused action shows the API detail
- **GIVEN** Paolo's case page is open on a `REFERRED` case and an administrator then changes Paolo's role to compliance
- **WHEN** Paolo submits "Request information" from the page he already had open
- **THEN** the panel shows "Your role (COMPLIANCE) is not permitted to perform this action." and the case stays "REFERRED"

#### Scenario: Field errors shown on an action form
- **WHEN** Paolo recommends a counter-offer with a rationale shorter than 10 characters, and requests information with no item ticked
- **THEN** the forms show "Write a rationale of 10 to 4,000 characters." and "Pick at least one item to request." next to the fields, and the case does not change

#### Scenario: Failed action shows the API detail
- **GIVEN** the e-signature simulator is in `OUTAGE` mode
- **WHEN** Marco runs the simulated acceptance on an approved case
- **THEN** the panel shows "The e-signature service is unavailable; nothing was signed. Try again." and the case stays "APPROVED"

### Requirement: Booking and failure in the UI
Loan operations and supervisors SHALL book a signed case from the case page, see the booking's keys, attempts and last error, and retry a failed booking; the disbursed case links to its loan account.

#### Scenario: F1 booked end to end
- **WHEN** Marco runs the simulated acceptance and submits the booking, and Ella approves it
- **THEN** the case shows "DISBURSED", the net proceeds ₱147,000.00 paid to "Synthetic Savings ••4410" marked SIMULATED, and a link to the loan account

#### Scenario: Lost core answer and retry
- **GIVEN** the core-banking simulator is set to `TIMEOUT_AFTER_CREATE` from the simulator panel
- **WHEN** Ella approves the F2 booking, the simulator is set back to `NORMAL`, and Marco presses "Retry booking"
- **THEN** the case first shows "BOOKING_FAILED" with the last error and attempt 1, then "DISBURSED" with attempt 2 and the same core key

### Requirement: Loan account view
The loan account page SHALL show the account number, borrower, masked payout account, terms, every instalment (number, due date, principal, interest, total) and the column totals as returned by the API, with a "Reconciled" badge when the API reports `reconciled` true.

#### Scenario: F1 schedule
- **WHEN** the F1 loan account is opened
- **THEN** it lists 24 instalments of ₱8,050.00, totals ₱150,000.00 principal, ₱43,200.00 interest and ₱193,200.00 total, and shows "Reconciled"

### Requirement: Simulator panel
The simulator page SHALL list every simulated service with its provider and mode, let every role except compliance change a mode among those the service supports, and state that it is demo-only.

#### Scenario: Toggle a simulator
- **WHEN** a user sets "credit-bureau" to `OUTAGE` and back to `NORMAL`
- **THEN** each change is shown, and the core-banking row is the only one offering `TIMEOUT_AFTER_CREATE`

### Requirement: Money display and entry
The backoffice SHALL display money from integer-centavo strings as pesos with two decimals and thousands separators, and convert peso entries with at most two decimals to integer centavos, without floating-point arithmetic.

#### Scenario: Money helpers
- **WHEN** "15000000" is displayed and "150000", "150000.5" and "120000.50" are entered
- **THEN** the display is "₱150,000.00" and the entries become "15000000", "15000050" and "12000050", while "1.234", "-5" and "abc" are rejected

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
