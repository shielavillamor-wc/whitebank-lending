# Tasks

## 0. API changes (owner decisions)

- [x] 0.1 Limit `PUT /simulators/:service` to every role except compliance. Verify with an API e2e test for scenario "Compliance cannot change a simulator"; the existing simulator e2e tests for scenarios "List simulators", "Switch the bureau to outage and back", "Invalid mode", "Unknown service", "Controls require sign-in" and "Controls disabled" must still pass
- [x] 0.2 Add `TRUST_PROXY` to `validateEnv` and `configureApp` (Express `trust proxy`). Verify with API e2e tests for scenarios "Separate limits behind the backoffice" and "Forwarded address ignored without trust", each in its own app instance with the env set before loading

## 1. Foundations

- [x] 1.1 Add the dependencies: `@whitebank/core` (workspace), react-hook-form, zod, @hookform/resolvers, server-only, class-variance-authority, clsx, tailwind-merge and lucide-react; dev dependencies vitest, @playwright/test and pg. Set `transpilePackages`. Add the design tokens and fonts (design D9) and the UI primitives in `src/components/ui`. Verify that `pnpm --filter @whitebank/backoffice build` passes
- [x] 1.2 Add `src/lib/format.ts` (`peso`, `toCentavos`, percent and time formatters) and `src/lib/actions-for.ts` (role × status → actions, queue statuses per role), with Vitest unit tests for scenario "Money helpers" and the D5/D7 tables. Wire `pnpm test` to run them

## 2. Session and shell

- [x] 2.1 Add the server-only session and API client, the `signIn` and `signOut` Server Actions, `src/proxy.ts` and the `/login` page (design D1, D2). Verify with a Vitest unit test of `signIn` with a stubbed API response (429 and 401 return the API detail) for scenario "Sign-in rate limit shown", and unit tests of `clientAddress` for scenario "Client-supplied forwarded address is not trusted" (including fewer entries than hops, empty entries and non-IP values → no address)
- [x] 2.2 Add the shell: sidebar with role-aware navigation, top bar with user, role and sign-out, the SIMULATED notice, the compliance read-only banner, the mobile drawer, and the `/` redirect (design D4, D9)
- [x] 2.3 Set up Playwright (design D10): config, global setup for the `whitebank_lending_e2e` database with the `_e2e` guard, API and backoffice web servers, the reset helper, API precondition helpers, and the root and backoffice `test:ui` scripts. Verify with Playwright tests for scenarios "Successful sign-in", "Wrong password", "Unauthenticated visit", "Sign-out" and "Officer navigation"

## 3. Lists and capture

- [x] 3.1 Add `/queue` and `/applications` with the status filter (design D5). Verify with Playwright tests for scenarios "Queue per role" and "Filter all applications"
- [x] 3.2 Add `/applications/new` with react-hook-form and Zod, and the capture Server Action (design D3, D8). Verify with Playwright tests for scenarios "Capture F1", "Invalid input is caught before sending" and "API error shown on the form"

## 4. Case view

- [x] 4.1 Add `/applications/[id]` with the header, stage bar, outcome banner, activity timeline and the compliance banner (design D6). Verify with Playwright tests for scenarios "Compliance is read-only" (case part) and "Small screen"
- [x] 4.1b Add the decision record with role-aware reads and the Replay action, plus the review, offer and booking sections with SIMULATED labels (design D6). Verify with Playwright tests for scenarios "F1 decision record and replay", "Decision record and replay follow read rights" and "Simulated labels and timeline"
- [x] 4.2 Add the action panel with every review and approval action (design D7, D3). Verify with Playwright tests for scenarios "F2 referral to approval in the UI", "Actions follow role and status", "Refused action shows the API detail" and "Field errors shown on an action form"
- [x] 4.3 Add the offer and booking actions and the booking section. Verify with Playwright tests for scenarios "F1 booked end to end" and "Failed action shows the API detail"

## 5. Accounts and simulators

- [x] 5.1 Add `/loan-accounts/[accountNumber]` (design D4). Verify with a Playwright test for scenario "F1 schedule"
- [x] 5.2 Add `/simulators` with mode changes. Verify with Playwright tests for scenarios "Toggle a simulator", "Lost core answer and retry" and "Compliance is read-only" (simulators part)

## 6. CI and documentation

- [x] 6.1 Add the Playwright job steps to `.github/workflows/ci.yml` (create the e2e database, install Chromium, build, run `pnpm test:ui`). Verify that CI passes on the branch
- [x] 6.2 Update the README (running the backoffice, `API_URL`, `TRUST_PROXY`, `TRUSTED_PROXY_HOPS` and the reverse-proxy assumption, creating the e2e database, building the API before the UI tests, the UI tests, a screen-by-screen demo script for the video) and `.env.example`. Verify that `pnpm test`, `pnpm build` and `pnpm test:ui` pass locally

## 7. Code review fixes

- [x] 7.1 Validate client-supplied ids and simulator names in every Server Action, and forward only known body fields; add `error.tsx` at the root (it wraps the signed-in layout, where an unreachable API fails first) and in `(app)`, plus `not-found.tsx`; anchor the proxy matcher; give the cookie a safe lifetime fallback; label the core account link SIMULATED. Verify with Vitest tests showing crafted ids never reach the API, a browser test against a backoffice whose API is unreachable (error page, never a crash page), and that the build and all browser tests pass

## Workflow follow-up

- Run `/spec-review` and `/wb-code-review` until clean, then archive and confirm that `openspec/specs/backoffice/spec.md` exists.
- After merge: deploy to the dev environment when its details arrive, and record the video.
