# Proposal

## Why

Every lending rule now runs in the API, but staff have no screen. The challenge is judged on a working app and a video of F1, F2, a failure case, the decision record, the loan account and the history, and that video needs a staff UI. The brief also requires the UI to be responsive. This is the last build change before deployment and the submission package.

## What Changes

- **Sign-in and session (Req 1.1, LND-PLT-001):**
  - A sign-in page posts the username and demo password to the backoffice server, which signs in against the API and keeps the token in an **httpOnly cookie**.
  - The browser never sees the token. Sign-out clears the cookie.
  - Unauthenticated visits to any page redirect to sign-in.
- **Backend-for-frontend (Eng. Standard 1, ADR 0003):**
  - All API calls are made by the backoffice server: Server Components for reads, Server Actions for changes. The server adds the bearer token, and the browser never calls the API.
  - API errors (RFC 9457) reach the page unchanged and are shown with their `detail` and field errors.
  - The UI hides actions a role can't take, but the API stays the control: nothing is decided in the browser.
- **Shell and navigation:**
  - The layout follows the prototype: a dark sidebar with role-aware navigation, a top bar with the signed-in user and role, and a "SIMULATED services" notice.
  - Below 860 px the sidebar becomes a drawer.
  - Compliance sees a read-only banner.
- **Work queue:** a landing page showing, for the signed-in role, the cases waiting on them:

  | Role | Cases shown |
  |---|---|
  | Officer | `REFERRED`, `INFO_REQUESTED`, `APPROVED` |
  | Approver | `PENDING_APPROVAL` |
  | Loan operations | `APPROVED`, `DOCUMENTS_SIGNED`, `BOOKING_FAILED`, `BOOKED` |
  | Supervisor | `BOOKING_PENDING_CHECK` |
  | Compliance | everything |

  Each row shows the reference, applicant, amount and tenor, status, grade and reason codes. There is also an all-applications list with a status filter.
- **Application capture:** a form for loan officers. It picks a seeded applicant and takes an amount in pesos (converted to integer centavos without floating point), a tenor and the three consents. The form is validated with react-hook-form and Zod, using the same limits the API enforces, and the result shows the automated outcome.
- **Case detail (the video's main screen):**
  - header, stage bar and outcome banner;
  - the **decision record**: score, grade, PD, rule results, reason codes with staff wording, versions, and a **Replay** button that shows `matches`;
  - the review history, the offer with its disclosure figures, the booking, and the **activity timeline** with actors, roles and statuses;
  - every SIMULATED input or step labelled.
- **Next action panel** (the actions this role can take in this status, each calling the existing endpoint):
  - request information and the simulated upload;
  - recommend (approve, counter-offer or decline, with override and decline reasons from `/review-codes`);
  - approve, decline or return, with the second-approval checkbox when the override is above threshold;
  - the simulated acceptance and e-signature;
  - submit booking, approve booking, and retry.
- **Loan account:** the account, its 24- or 36-row schedule, the totals and a "Reconciled" badge.
- **Simulator panel:** the demo failure toggles (`GET/PUT /simulators`) for all six simulated services, including the core's `TIMEOUT_AFTER_CREATE`, labelled demo-only.
- **Tests:**
  - **Playwright** end-to-end tests drive the real backoffice and API through F1, F2 and the core failure-and-retry case, plus sign-in, role checks and form errors.
  - **Unit tests** cover the money and format helpers.
  - CI starts the API and the backoffice for the Playwright run.

## Capabilities

### New Capabilities
- `backoffice`: the staff web UI. It covers sign-in and session, role-aware navigation and work queues, application capture, case detail (decision record, replay, review, offer, booking, activity), the next-action panel, the loan account view, simulator controls, error display and responsive layout.

### Modified Capabilities
- `simulated-services` (owner decision): compliance can no longer change simulator modes (`PUT /simulators/:service` returns 403). Listing stays open to every role, so the read-only banner is true and the API enforces it.
- `staff-access` (owner decision): the sign-in rate limit is per client IP behind the backoffice. A new `TRUST_PROXY` setting lets the API take the client IP from `X-Forwarded-For` sent by the backoffice server. The backoffice forwards only an address recorded by a configured trusted reverse proxy (`TRUSTED_PROXY_HOPS`), never one the browser supplied. With no proxy configured, staff share one limit, which is the safe default.

## Impact

- **Code:** `apps/backoffice`:
  - Next.js 16 App Router, Tailwind 4, shadcn/ui components, react-hook-form and Zod;
  - a server-only API client, Server Actions for every change, and `src/proxy.ts` (Next 16's request interception) for the sign-in redirect;
  - pages under `src/app`, helpers under `src/lib`.
- It reuses `@whitebank/core` for money formatting and peso-to-centavo conversion (bigint, no floating point) and for code catalogues where they help.
- **API (two small changes from the owner decisions above):** the simulator PUT roles, and `TRUST_PROXY` (Express `trust proxy`) in the env validation and app setup.
- **Dependencies (new, backoffice only):**
  - `@whitebank/core` (workspace), `react-hook-form`, `zod`, `@hookform/resolvers`, `server-only`;
  - the shadcn/ui primitives (Radix, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`);
  - `@playwright/test`, `vitest` and `pg` (dev).
- **CI:** a job step that installs the Playwright browser, migrates and seeds the test database, starts the API and the backoffice, and runs the Playwright tests.
- **Out of scope:**
  - The borrower channel.
  - Revealing the government ID and its audit (the API exposes only the masked value).
  - SLAs, queue assignment and reassignment.
  - Dashboards and reports.
  - Dark mode.
  - Internationalisation.
  - Committee screens.
- **Assumptions (brief silent):**
  - **Session:** the token lives in an httpOnly, SameSite=Lax cookie (Secure in production), lasting the API token's 8 hours.
  - **Calls:** every API call is made by the backoffice server (Server Components and Server Actions), so there is no CORS exposure and no token in browser storage.
  - **Work queues** are status-based views over `GET /applications` with no assignment, because the API has no owner field yet.
  - **Money entry:** amounts are typed in pesos with up to 2 decimals and converted with `pesosToCentavos`. Display uses `formatPeso` on bigint values, and the UI does no arithmetic on money.
  - **Visual design:** the prototype's tokens (ink sidebar, gold accent, Manrope and JetBrains Mono). It is a staff tool, so the layout is dense; the target widths are 360 px and up.
  - **Test strategy:** the browser tests run against a real API on their own database (`whitebank_lending_e2e`), with their own ports, as a separate command (`pnpm test:ui`). The API's e2e database is never shared.
  - **Test dates (owner decision):** the browser tests use the API's real clock and assert only facts that don't depend on the date (grade, outcome, reason codes, money). Where they show a score or due date they compare it with what the API returns. The exact score 746 stays pinned in the API's own tests.
- **Traceability:** Req 1.1, 2.1, 3.4, 4.1–4.4, 5.1–5.4, 6.1; brief "responsive UI"; Eng. Standards 1, 7, 8; PRD LND-PLT-001; ADR 0002 R2 (money display), ADR 0003 (backend enforcement).
