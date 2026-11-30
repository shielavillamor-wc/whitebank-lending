# Design

## Context
- **The monorepo build:** pnpm and Turborepo build `packages/core` and `packages/contracts` (CommonJS `dist`), `apps/api` (Nest `dist`, with a CLI `dist/database/cli.js` that has `run` and `seed`), and `apps/backoffice` (Next 16 `next build` and `next start`).
- **The API's environment:** it requires `DATABASE_URL` and a `JWT_SECRET` of at least 32 characters (rejecting placeholders). The CLI reads `DATABASE_URL` and `DEMO_PASSWORD` from the environment, with no `.env` file needed. `/health` is public. `app.listen(port)` binds every interface.
- **The backoffice's environment:** it reads `API_URL` at request time on the server, and its `start` script is plain `next start`.
- **Compose today:** the existing `docker-compose.yml` has only `db`, used by `pnpm db:up`.

## Decisions

### D1. One multi-purpose image
- **Stages:**
  - `deps`: `node:22-alpine`, then `corepack enable && corepack prepare pnpm@9.15.9 --activate`, so pnpm is never downloaded at container start. It copies `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, any `.npmrc`, and **every workspace `package.json`** (`apps/api`, `apps/backoffice`, `packages/core`, `packages/contracts`), then runs `pnpm install --frozen-lockfile`.
  - `build`: copy the sources, run `pnpm build`.
  - `run`: the built tree, `NODE_ENV=production`.
- **Starting the apps** (neither needs pnpm or Corepack at run time):
  - the API: `node dist/main.js` in `/app/apps/api`;
  - the backoffice: `node_modules/.bin/next start -p 3000 -H 0.0.0.0` in `/app/apps/backoffice`.
- **`.dockerignore` excludes:**
  - `node_modules` at every level, `.next`, every `dist`;
  - `.turbo`, `coverage`, `playwright-report`, `test-results`, `blob-report`;
  - `.git`;
  - every `.env*` except `.env.example`.
- **Why one image:** both apps run from it with different commands. It's simpler and more reliable than `pnpm deploy` per app, which would have to carry the workspace packages' `dist` (gitignored, so it may be excluded from the copy). The larger image is acceptable for a local review stack.

### D2. Compose services
- **Ports are bound to `127.0.0.1` only**, never to the reviewer's local network: `127.0.0.1:${POSTGRES_PORT:-5432}:5432`, `127.0.0.1:4000:4000` and `127.0.0.1:3000:3000`.
- **Only two values may come from the host.** Compose reads the root `.env` automatically, so only `JWT_SECRET` and `POSTGRES_PORT` may come from the host. `DATABASE_URL`, `API_URL`, `CORS_ORIGIN`, `DEMO_PASSWORD`, `COOKIE_SECURE` and `TRUSTED_PROXY_HOPS` are literal values in the compose file.
- **`db`:**
  - `postgres:16`, with health check `pg_isready -U whitebank -d whitebank_lending` (interval 3 s, 20 retries);
  - the `pgdata` volume. It is shared with `pnpm db:up`, which is harmless because the seed is idempotent; the README notes it.
- **`api`:**
  - waits for `db` to be healthy;
  - `environment` has `JWT_SECRET: ${JWT_SECRET:-}`, which passes an operator's value through or stays empty, plus literal `DATABASE_URL=postgres://whitebank:whitebank@db:5432/whitebank_lending`, `DEMO_PASSWORD=whitebank-demo`, `API_PORT=4000` and `CORS_ORIGIN=http://localhost:3000`;
  - command in `/app/apps/api`, written with `$$` so Compose does not expand it. When `JWT_SECRET` is empty it generates one with Node: `crypto.randomBytes(32).toString("hex")`, 64 hex characters that pass the length and placeholder checks. It then runs `node dist/database/cli.js run`, then `node dist/database/cli.js seed`, then `exec node dist/main.js`. The seed is idempotent, so restarts are safe;
  - port 4000;
  - health check `wget -qO- http://127.0.0.1:4000/health` (start period 30 s, interval 3 s, 40 retries), because the migrations and the seed run before the API listens.
  - A generated secret changes on each container start, so a restart signs everyone out. That's acceptable for a demo; set `JWT_SECRET` to keep sessions.
- **`web`:**
  - waits for `api` to be healthy;
  - command `node_modules/.bin/next start -p 3000 -H 0.0.0.0` in `/app/apps/backoffice`;
  - environment `API_URL=http://api:4000`, `COOKIE_SECURE=false`, `TRUSTED_PROXY_HOPS=0`;
  - port 3000.
  - **Sign-in limit:** `TRUST_PROXY` is unset on the API, so every sign-in reaches it from the `web` container and all users of this stack share one limit (10 a minute). That's fine for one reviewer, and the README mentions it.
- **`pnpm db:up`** stays `docker compose up -d db`.

### D3. `COOKIE_SECURE` (fails safe)
- A pure helper `cookieSecure(env)` in `apps/backoffice/src/lib/cookie-secure.ts` decides the flag:
  - exactly `"false"` turns it off;
  - exactly `"true"` turns it on;
  - unset follows `NODE_ENV === "production"`;
  - **any other value turns it on**, so a typo never weakens it.
- `session.ts` uses it.
- **Vitest cases:** unset + production → on; unset + development → off; `"true"` → on; `"false"` → off; `"1"`, `"yes"` and `"TRUE "` → on.
- The README states the flag must stay on (the default) behind HTTPS.

### D4. Verification
- **Clean start:** `docker compose down -v && docker compose up --build` on the author's machine.
- **Smoke test:** a committed Playwright spec, `apps/backoffice/e2e-docker/smoke.spec.ts`, with its own config `apps/backoffice/playwright.docker.config.ts`.
  - Base URL `http://localhost:3000`, and no web server (the stack is already running).
  - Steps: sign in as Paolo, capture F1, see APPROVED, open the decision record, replay, and see "Replay matches the stored decision".
  - Run by hand with `pnpm --filter @whitebank/backoffice test:docker` after `docker compose up`. The author runs it and pastes the result into the PR.
  - CI does not run it: CI builds the image (below), and the existing `test:ui` covers the same flows.
- **CI:** a `docker build .` step, so the image keeps building.
- **Port clash:** if a local Postgres already owns 5432, `POSTGRES_PORT=5433 docker compose up` works. This is documented.

### D5. ADR 0001
ADR 0001's context still assumes a provided dev environment, and its "Reconsider if" names the case where none can host the stack. A dated amendment records the owner's decision: no dev environment exists, so reviewers run the stack locally with Docker Compose. Rules R1–R3 are unchanged. The owner signs it off at PR review.

## Risks / Trade-offs
- **First build time:** the first build downloads packages and fonts, which takes a few minutes. Documented.
- **Image size:** one image carries both apps and the dev dependencies. Acceptable for review.
- **Secret regenerated on restart:** a restart signs everyone out. Acceptable, and documented.
- **Shared sign-in limit:** everyone using the stack shares one limit, as described in D2. Documented.
