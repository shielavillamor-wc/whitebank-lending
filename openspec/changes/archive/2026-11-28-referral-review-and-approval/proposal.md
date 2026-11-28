# Proposal

## Why

Referred applications currently stop at `REFERRED` with no way forward. F2, the referral flow scored by Credit Risk and the business owner, needs a person to finish the case:
- a loan officer reviews it, asks the borrower for documents and recommends terms, with any override justified;
- an approver approves within their authority as a different person from the recommender.

Req 4 (referral review, approval, authority limits, maker-checker, overrides with reasons) cannot be shown without this. Booking, the next change, starts from an approved application with approved terms, so this has to come first.

## What Changes

- **Information request (Req 4.1, LND-WF-005):**
  - A loan officer asks the borrower for documents on a `REFERRED` application. Items: bank statements for 3 months, certificate of employment, latest income tax return. Due in 3 or 5 days.
  - The status becomes `INFO_REQUESTED`.
- **Simulated borrower upload and bank-statement analysis (Eng. Standards 8–9):**
  - There is no borrower channel in the MVP. A demo-only endpoint simulates the borrower uploading the requested documents.
  - A new SIMULATED statement-analysis service behind a `StatementAnalysisPort` returns the average salary credit and recurring obligations. Like the bureau and AML simulators, it can be switched to `OUTAGE` or `TIMEOUT`.
  - A successful analysis sets the applicant's verified income. In F2, Joel Reyes' verified income becomes ₱54,800.00.
  - Either way the case returns to `REFERRED` for review. If the analysis is unavailable, the income stays as it was and the activity history says so.
- **Officer recommendation (Req 4.2, LND-DEC-009/010):**
  - On a `REFERRED` application the officer recommends one of: approve as requested, a counter-offer (amount and tenor within product limits), or decline. A written rationale is always required.
  - Terms are priced at the automated decision's grade (ADR 0002 interest rule).
  - **Overrides:** compared against the **requested terms**, a recommendation is an override when it declines or changes the amount or tenor. An override needs an override reason code.
  - It is **above threshold** when it declines or moves the amount by ₱50,000 or more; otherwise it is below threshold.
  - The status becomes `PENDING_APPROVAL`.
- **Approver decision (Req 4.3–4.4, LND-DEC-011, LND-WF-008):** an approver acts on a `PENDING_APPROVAL` application in one of three ways:
  - **Approve:** only for an approve or counter-offer recommendation, and only when:
    - the approver is a different user from the recommending officer (maker-checker, enforced in the API);
    - the amount is within their authority limit and the grade is one they may approve, otherwise **403** "above your authority";
    - for an above-threshold override, they explicitly confirm the second approval.
    The status becomes `APPROVED` with the approved terms recorded.
  - **Decline:** with a decline reason (D01–D03). The status becomes `DECLINED`.
  - **Return to officer:** with a note. The status goes back to `REFERRED`.
- **Records and reads:**
  - Recommendations and approver decisions are append-only records.
  - `GET /applications/:id/review` returns the information requests, analyses, recommendations and approver decisions to the roles allowed to see applicant financial data.
  - `GET /review-codes` lists the information items, override reasons and decline reasons.
  - Every transition writes a case activity entry. A simulated borrower step is recorded with actor "Borrower (SIMULATED)" (role `BORROWER`).
- **Duplicate protection:** `INFO_REQUESTED` and `PENDING_APPROVAL` count as open statuses, so a second application is still blocked while one is in review.

## Capabilities

### New Capabilities
- `referral-review`: information requests, the simulated borrower upload, officer recommendations with override classification and reasons, and the review history read.
- `credit-approval`: approver decisions (approve, decline, return), authority limits, maker-checker and the above-threshold second approval.

### Modified Capabilities
- `loan-applications`: duplicate protection counts the new open statuses `INFO_REQUESTED` and `PENDING_APPROVAL`, and the case activity history allows a simulated borrower actor ("Borrower (SIMULATED)", role `BORROWER`).
- `simulated-services`: adds the simulated statement-analysis provider and its failure toggle.

## Impact

- **Code:**
  - `packages/core`: review statuses, override and authority rules as pure functions, and the review code catalogues.
  - `packages/contracts`: `StatementAnalysisPort`.
  - `apps/api`:
    - a review module and an approvals module;
    - the `SimStatements` simulator;
    - migration `1764489600000-referral-review-and-approval`, which adds `info_request`, `recommendation` and `approval_decision`, extends the status CHECK and the open-application index, and adds a synthetic `statement_income_centavos` column to `applicant` with seed values.
- **Dependencies:** none new.
- **Out of scope:**
  - Booking, offers and e-signature (next change).
  - Credit committee and L2/L3 approvers, withdrawals, reassignment and queues, SLAs and due-date expiry, a real borrower channel and real document files.
  - The backoffice UI (later change).
- **Assumptions (brief silent; owner decisions marked):**
  - **Override base (owner decision):** the requested amount and tenor, because the automated decision produces no recommended amount.
  - **Above authority (owner decision):** a 403 with the approver's limit in the detail. There is no committee routing.
  - **Unscored referrals:** a referral the engine did not score (for example a bureau outage) has no grade and therefore no price, so it can only be recommended for decline. Recommending approval returns 409.
  - **Referrals with grade D or E:** these can exist when AML was unavailable and the score was below 600. An L1 approver cannot approve them (403).
  - **Verified income:** a successful statement analysis writes the verified income onto the applicant record. The stored decision record is not changed, and its replay is unaffected because it uses its own stored inputs.
  - **Simulated upload:** callable by loan officers, so the F2 demo can be run from the backoffice. It is turned off with the existing `SIMULATOR_CONTROLS_ENABLED=false` (404).
  - **Approved terms:** recorded on the approver decision. Showing approved terms in the application view, and auto-approved terms for booking, belong to the booking change.
  - **Reason codes:** override reasons are the prototype's six (O01–O06). Decline reasons D01–D03 are shared by the officer's decline recommendation and the approver's decline. A recommended decline is always an above-threshold override, justified by its decline reason.
- **Traceability:** Req 4.1, 4.2, 4.3, 4.4, 5.4 (activity), 6.2 (tests); Eng. Standards 1, 2, 4, 8, 9; PRD LND-WF-005, LND-WF-008, LND-DEC-009, LND-DEC-010, LND-DEC-011; ADR 0002, ADR 0003 R4.
