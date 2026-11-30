# Proposal

## Why

The organisers confirmed there is no dev environment, but a working deployment is part of the submission-quality score, and the WhiteBank and AI'm Ready reviewers must be able to see the app working. The owner chose a one-command Docker setup: reviewers run `docker compose up` and get the database, the API (migrated and seeded) and the staff UI, with nothing else to install.

## What Changes

- **One image for the monorepo.** A root `Dockerfile` installs with the frozen lockfile and builds every package; the same image runs either the API or the backoffice. A `.dockerignore` keeps local artefacts and secrets out (`node_modules`, `.next`, `dist`, `.env*` except `.env.example`, test output).
- **`docker compose up` starts the whole stack:**
  - `db`: Postgres 16 (the existing service), with a health check.
  - `api`: waits for the database, runs the migrations and the seed, then starts the API on 4000. It generates a random `JWT_SECRET` at start unless one is given, so no secret is committed.
  - `web`: the staff UI on 3000, waiting for the API's `/health`, with `API_URL=http://api:4000`.
- **Ports:** all bound to `127.0.0.1` only. The database's port is configurable (`POSTGRES_PORT`, default 5432) for machines that already run Postgres; the API (4000) and UI (3000) ports are fixed.
- **Session cookie over plain HTTP:** the backoffice gains `COOKIE_SECURE`. Only an exact `false` turns `Secure` off; the default is on in production, and any other value keeps it on. The compose stack sets `false`, because it serves `http://localhost`, where some browsers drop `Secure` cookies.
- **`pnpm db:up`** keeps working for development: it starts only the `db` service.
- **README "For reviewers":** the one command, the URL, the demo accounts, the demo script, how to reset (`docker compose down -v`), and the prerequisites (Docker only).

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. No requirement changes: this packages the existing behaviour. (`skip_specs: true`.)

## Impact

- **Files:** `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `apps/backoffice/src/lib/cookie-secure.ts` and `session.ts`, a Docker smoke spec, README, `.env.example`, and an amendment to ADR 0001 (no dev environment, so reviewers run the stack locally).
- **CI:** builds the image (`docker build`), so a broken Dockerfile fails the PR.
- **Dependencies:** none new; uses the `node:22-alpine` and `postgres:16` images.
- **Out of scope:** public hosting, TLS, production hardening, image publishing.
- **Assumptions:** reviewers have Docker Desktop (or an equivalent) and network access for the first image build (npm packages and Google Fonts). The stack is for local review with synthetic data only, so the shared demo password is acceptable.
- **Traceability:** Program Mechanics deliverable 1 ("working deployment"), replaced by a reviewer-run stack because no dev environment exists; Eng. Standard 10 (documentation).
