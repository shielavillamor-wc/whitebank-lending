# Design

## Context

- **API:** the API (port 4000) provides every endpoint the UI needs:
  - auth: `/auth/login`, `/auth/me`;
  - reads: `/applicants`, `/applications[?status]`, `/applications/:id` with `/activity`, `/decision`, `/review`, `/offer` and `/booking`;
  - codes: `/reason-codes`, `/review-codes`;
  - `/decision-records/:id/replay`;
  - review and booking POSTs;
  - `/loan-accounts/:accountNumber`;
  - `GET/PUT /simulators`.

  Errors are RFC 9457 problem+json, with `detail` and optional `errors[{field,message}]`. Money is sent as integer-centavo strings.
- **Backoffice:** `apps/backoffice` is an untouched Next.js 16.4 scaffold: App Router, `cacheComponents: true`, `partialPrefetching: true`, Tailwind 4 CSS-first, no UI library.
- **What Next 16 changes here** (from `node_modules/next/dist/docs`):
  - `cookies()` is async, and cookies can be set or deleted only in Server Functions or Route Handlers;
  - `middleware.ts` is now `src/proxy.ts`, Node only;
  - `params` and `searchParams` are Promises;
  - with Cache Components, runtime data such as `cookies()` must be read inside `<Suspense>`, otherwise the build fails;
  - `export const dynamic` is removed (`instant = false` opts a route out of instant-navigation validation);
  - `refresh()` and `revalidatePath()` come from `next/cache`, `redirect()` from `next/navigation`, and `next lint` is removed.
- **Look and feel:** `docs/reference/prototype-notes.md` describes the prototype's screens and design tokens.

## Goals / Non-Goals

**Goals:**
- Show the whole video path with the real API: F1 auto-approve to disbursed, F2 referral to approval to disbursed, the core's lost answer and retry, the decision record with replay, the loan account, and the history.
- Keep the token server-side, show every API error faithfully, and make nothing a client-side control.
- A responsive, dense staff UI that matches the prototype's look.

**Non-Goals:** the borrower channel, government-ID reveal, assignment and SLA, dashboards, dark mode, i18n, optimistic UI.

## Decisions

### D1. Session and API access (server-only)
- **`src/lib/session.ts`** (`import 'server-only'`):
  - cookie `wb_session` holds the API token: `httpOnly`, `sameSite: 'lax'`, `secure` in production, `path: '/'`, `maxAge` set to the token's remaining lifetime;
  - `getToken()` reads it with `await cookies()`.
- **`src/lib/api.ts`** (server-only): `api<T>(path, { method, body })`.
  - It reads `API_URL` (server env, default `http://localhost:4000`) after the request APIs, so the URL is never baked into a prerender.
  - It sends `Authorization: Bearer <token>` and parses the JSON or problem+json body.
  - It returns `{ ok: true, data }` or `{ ok: false, status, problem }`.
  - A 401 on a read redirects to `/login?expired=1`.
- **Sign-in and sign-out are Server Actions** (`src/app/login/actions.ts`):
  - `signIn(prev, formData)` posts to `/auth/login`.
    - On 200 it sets the cookie and calls `redirect('/queue')`.
    - On 401 or 429 it returns the API `detail` ("Invalid username or password" or "Too many sign-in attempts. Wait a minute and try again.").
  - `signOut()` deletes the cookie and calls `redirect('/login')`.
- **Forwarded client address.** The browser can send its own `X-Forwarded-For`, and Next passes it through unchanged, so the backoffice never trusts the header blindly. A new backoffice env var, `TRUSTED_PROXY_HOPS` (default `0`), sets how many reverse proxies in front of the backoffice append the client address.
  - With `0`, there is no trusted proxy: `signIn` forwards **no** `X-Forwarded-For`, so the API sees the backoffice's own address. Staff then share one sign-in limit, which is the safe default and the same as today.
  - With `N ≥ 1`, `signIn` takes the entry `N`-th from the right of the incoming `x-forwarded-for` (the address the outermost trusted proxy recorded) and forwards only that value. Anything the browser added further left is ignored.
  - The pure helper `clientAddress(header, hops)` in `src/lib/client-address.ts` is unit-tested.
- **API side (owner decision):**
  - `TRUST_PROXY` is a new optional env var, validated in `validateEnv` and applied in `configureApp` as Express `trust proxy` (for example `loopback` or a hop count). It is unset by default, which keeps today's behaviour.
  - With it set, the throttler's `req.ip` is the forwarded client address. The README documents that it must name only the backoffice hop.
  - **Deployment assumption, documented in the README:** per-person limits need a reverse proxy in front of the backoffice that **overwrites or appends** `X-Forwarded-For` with the real client address, with `TRUSTED_PROXY_HOPS` set to match.
- **`src/proxy.ts`** (optimistic check only):
  - matcher `['/((?!api|_next/static|_next/image|favicon.ico|login).*)']`;
  - redirects to `/login` when `wb_session` is missing.
  - The real check is the API's 401 on every call.
- **Current user:** `getMe()` calls `/auth/me` once per request, memoised with React `cache()`. The shell and the action panel use it.

### D2. Rendering with Cache Components
- Every page that reads the session renders a static frame and puts the data component inside `<Suspense fallback={<Skeleton/>}>`, passing the `params` and `searchParams` Promises down to be awaited inside the boundary.
- The root layout reads no session at top level. The shell's user block (name, role, sign-out) is its own Suspense-wrapped async component.
- Data pages export `instant = false`, which opts session-reading routes out of instant-navigation validation; the export is valid with Cache Components (`route-segment-config`). If validation passes without it, it can be dropped.
- No `'use cache'` anywhere: every read is per-user and per-request.

### D3. Changes are Server Actions
- **One action module** (`src/app/actions.ts`, `'use server'`) with one function per API POST or PUT:
  - capture and the decision retry;
  - info request, simulated upload, recommend, approval decision;
  - simulated acceptance, booking submit, approve and retry;
  - simulator mode.
- **Behaviour:**
  - Each action calls `api()` and returns `ActionResult = { ok: true, data } | { ok: false, detail, fieldErrors }` for `useActionState` or a direct call.
  - On success it calls `refresh()` (and `revalidatePath` of the case path), so the server-rendered case view updates.
  - Capture redirects to the new case on success.
- **Forms:**
  - The capture and recommendation forms are Client Components using react-hook-form with a Zod resolver. They submit the parsed values to the action inside `startTransition`.
  - The simpler forms (info request, approval decision, booking buttons, simulators) use `<form action>` with `useActionState`.
  - Field errors returned by the API map onto the form fields by `field` name; anything else shows in a form-level alert with the API `detail`.

- **Server Actions are public endpoints:** their bound ids come from the client. Every action checks application, request and decision-record ids against the UUID format, and simulator names against the six known services, before building an API path. It forwards only the known body fields. A bad value returns an error result without calling the API.
- **Failed reads** show a friendly error page with a retry button, never the bare crash page. `src/app/error.tsx` wraps the signed-in layout (where `getMe` fails first when the API is unreachable); `(app)/error.tsx` handles page-level failures inside the shell. Unknown cases and accounts show `not-found.tsx`.

### D4. Pages and routes

| Route | Content |
|---|---|
| `/login` | sign-in form, demo accounts listed (synthetic) |
| `/queue` | role-based work queue (D5) |
| `/applications` | all applications, status filter via `?status=` |
| `/applications/new` | capture form (officer); applicants from `/applicants` |
| `/applications/[id]` | case view (D6) and action panel (D7) |
| `/loan-accounts/[accountNumber]` | account, schedule table, totals, Reconciled badge |
| `/simulators` | six services with provider, mode and a mode select limited to the service's modes (core: 4, others: 3), labelled demo-only |

- `/` redirects to `/queue`.
- Navigation per role:
  - officer: Work queue, Applications, New application, Simulators;
  - others: Work queue, Applications, Simulators.
- The simulators page's mode lists are kept in the UI as a constant mirroring `allowedModes`; the API still validates.

### D5. Work queue
The work queue fetches `GET /applications?status=X` for each status the role is responsible for, merges the results, and sorts them newest first.

| Role | Statuses |
|---|---|
| Officer | `REFERRED`, `INFO_REQUESTED`, `APPROVED` (officers may run the simulated acceptance) |
| Approver | `PENDING_APPROVAL` |
| Loan operations | `APPROVED`, `DOCUMENTS_SIGNED`, `BOOKING_FAILED`, `BOOKED` |
| Supervisor | `BOOKING_PENDING_CHECK` |
| Compliance | all (no filter) |

Columns: reference (link), applicant, amount / tenor, status pill, grade badge, and reason codes from the application view's decision summary.

### D6. Case view
- **Loading:** reads are made in parallel:
  - application and activity;
  - the decision, only for officer, approver, loan operations and compliance; the supervisor gets a note "Your role cannot view the decision record";
  - the review, only for officer, approver and compliance;
  - the offer and the booking.

  A 404 on the decision, offer or booking means "not yet" and is not an error. The **Replay** button is shown only to officer, approver and compliance (the replay endpoint's roles).
- **Sections:**
  - header and stage bar: Captured → Decided → Review → Approval → Signed → Booking → Disbursed, with declined and failed variants;
  - outcome banner;
  - decision record: score with a 450–820 scale, grade badge, PD, the 7 rule results (✓ ✕ !), reason codes with staff text, versions, inputs' providers with a SIMULATED tag, and the **Replay** button (a Server Action calling `/decision-records/:id/replay`, showing "Replay matches the stored decision" or the mismatch);
  - review history;
  - offer and disclosure;
  - booking: keys, attempts, last error, payout, and the account link;
  - activity timeline.
- **Layout:** two columns at ≥ 1024 px (content 1.65fr, actions and timeline 1fr), and one column below.

### D7. Action panel (role × status → actions)

| Status | Role | Actions |
|---|---|---|
| `REFERRED` | officer | request information (items, due 3/5 days), recommend (approve / counter-offer / decline; amount, tenor, override reason, decline reason, rationale) |
| `INFO_REQUESTED` | officer | simulated upload for the open request |
| `PENDING_APPROVAL` | approver | approve (second-approval checkbox shown and required when `overrideLevel` is `ABOVE`), decline (reason), return (note) |
| `APPROVED` | officer, loan operations | simulated acceptance and e-sign |
| `DOCUMENTS_SIGNED` | loan operations | submit booking |
| `BOOKING_PENDING_CHECK` | supervisor | approve booking |
| `BOOKING_FAILED`, `BOOKED` | loan operations, supervisor | retry booking |
| `SUBMITTED` | officer | retry decision |

- Compliance gets no panel.
- The mapping is a pure function `actionsFor(role, status, context)` in `src/lib/actions-for.ts`, unit-tested.
- The API remains the control: the UI hides what is not allowed, and any refusal is shown as returned.

### D8. Money and formatting (`src/lib/format.ts`)
- **Display:** `peso(centavoString)` gives `formatPeso(BigInt(s))` from `@whitebank/core`.
- **Entry:** `toCentavos(pesoInput)` strips commas, then applies `pesosToCentavos` (at most 2 decimals) and returns the string; it rejects anything else.
- **Zod:** the capture amount uses a refine with `toCentavos` and compares bigint limits from the product (`/products/PL`), so the client message matches the API's ("Amount must be between ₱20,000.00 and ₱500,000.00."). The tenor uses the product's limits with "Tenor must be 6 to 36 months.". `toCentavos` rejects negative and zero amounts.
- **Reconciled badge:** it reads the API's `reconciled` flag and `totals`; the UI sums nothing.
- **Other formatters:** percentages ("1.7%"), dates (`YYYY-MM-DD` as is), and timestamps in Asia/Manila.
- **No `number` arithmetic on money anywhere in the UI.**
- `@whitebank/core` is a CommonJS workspace package; Next compiles it through `transpilePackages: ['@whitebank/core']`.

### D9. UI kit and styling
- **Components:** shadcn/ui-style primitives in `src/components/ui`: Button, Input, Label, Card, Badge, Table, Select (native), Checkbox (native), Textarea, Alert, Skeleton, Sheet (mobile nav).
  - They are generated with the shadcn CLI (Tailwind 4 mode) when it runs offline-safe.
  - Otherwise they are hand-written to the same API with `class-variance-authority`, `clsx` and `tailwind-merge`, and `lucide-react` icons.
- **Design tokens** go in `globals.css` `@theme`, from the prototype:
  - ink 900/800/700, slate 600/500/050, gold 500/700/050;
  - green, red and blue 700/050, lavender;
  - grade badge colours;
  - card radius 14 px and button radius 12 px;
  - fonts Manrope (body) and JetBrains Mono (ids, keys, numbers) via `next/font/google`.
- **Mobile:** the sidebar is a `Sheet` below 860 px, and tables scroll inside their card, never the page.

### D9a. API changes in this change (owner decisions)
- `SimulatorsController.set` is limited to `@Roles(LOAN_OFFICER, APPROVER, LOAN_OPERATIONS, LOAN_OPS_SUPERVISOR)`; `list` keeps `ALL_ROLES`. The UI shows the controls to every role except compliance.
- `TRUST_PROXY`: see D1. API e2e tests cover both rate-limit scenarios, and the compliance 403 on PUT.

### D10. Testing
- **Unit (Vitest, `apps/backoffice/src/**/*.test.ts`):** `peso`, `toCentavos`, `actionsFor`, and the work-queue status map. These run under `pnpm test`.
- **Browser (Playwright, `apps/backoffice/e2e`, `pnpm test:ui`):**
  - **Database:** `E2E_DATABASE_URL`, default `postgres://whitebank:whitebank@localhost:5432/whitebank_lending_e2e`.
    - It is created locally once with `createdb -O whitebank whitebank_lending_e2e`; the README documents this. CI creates it with `psql`.
    - The global setup **refuses any database whose name does not end in `_e2e`**.
    - It drops and recreates the `public` schema through `pg`, then runs the API CLI `run` and `seed` with `DATABASE_URL=E2E_DATABASE_URL` and `DEMO_PASSWORD=whitebank-demo` set explicitly in the child environment. dotenv does not override variables that are already set, so `apps/api/.env` can never point it at the dev database.
  - **Servers** (Playwright `webServer`, built artefacts only; CI and `test:ui` build first):
    - the API with `node apps/api/dist/main` and `API_PORT=4100`, `DATABASE_URL=E2E_DATABASE_URL`, a 32+ character test `JWT_SECRET`, `PROVIDER_TIMEOUT_MS=500`, `LOGIN_RATE_LIMIT=1000`, `TRUST_PROXY=loopback` and `CORS_ORIGIN=http://localhost:3100`;
    - the backoffice with `next start -p 3100` and `API_URL=http://localhost:4100`.
  - **Isolation:**
    - Tests run serially (`workers: 1`).
    - `resetCases()` runs before each spec file through `pg`:
      - `TRUNCATE repayment_instalment, loan_account, booking, loan_offer, approval_decision, recommendation, info_request, decision_record, case_activity, loan_application, sim_core_account, sim_payout`;
      - restart `application_reference_seq` (1001) and `sim_core_account_seq` (1201);
      - re-run the API seed (`node apps/api/dist/database/cli.js seed` with the same explicit env). It upserts staff (roles, authority) and applicants (incomes, obligations, statement income, disbursement account), so every value a test changed is restored. The backoffice never imports API source.
    - Simulators go back to `NORMAL` through `PUT /simulators/*` as an officer.
  - **Preconditions:** a spec arranges its state through the API on port 4100 with `fetch` and demo tokens (for example "F2 referred, F1 awaiting its check"). It then asserts only what the UI shows, and drives through the UI only the steps the scenario is about.
  - **"Nothing is sent":** the test asserts that no application exists for the applicant through `GET /applications` on port 4100.
  - **Role change mid-session** ("Refused action shows the API detail"): the test updates `staff_user.role` through `pg` after the page has loaded, and the reset restores it.
  - **Dates:** assertions avoid date-dependent values. A score or due date is compared with the value the API returns.
  - **Specs:** auth, navigation and responsive behaviour, queue, capture, F1 decision and replay, F2 review to approval, F1 booking, the lost core answer and retry, the loan account, simulators, and the e-sign outage error. Each test is named after its scenario.
- **CI:** after `pnpm test`, create `whitebank_lending_e2e`, run `pnpm --filter @whitebank/backoffice exec playwright install --with-deps chromium`, then run `pnpm test:ui`.

## Risks / Trade-offs

- **Browser tests take time** (about 1–2 minutes) and need Chromium in CI. That's acceptable; they are the evidence for the video flows.
- **The shadcn CLI may need network access.** The hand-written fallback keeps the same component API.
- **The work queue makes one API call per status.** That's fine for the MVP volume; an API filter for several statuses could come later.
- **The simulator mode list is duplicated in the UI.** The API validates it, so drift only hides an option.
- **The UI follows roles but never enforces them.** It reflects the API, and the API e2e tests remain the proof of enforcement.

## Migration Plan

There is no data migration. New environment variable `API_URL` (backoffice, server-only), documented in the README and `.env.example`. Deployment runs `next build` and `next start` next to the API.

## Open Questions

- The dev environment is still pending. The deployment target affects only `API_URL` and the cookie `secure` flag.
