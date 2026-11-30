# Tasks

## 1. Image and stack

- [x] 1.1 Add the root `Dockerfile` and `.dockerignore` (design D1). Verify that `docker build -t whitebank-lending .` succeeds from a clean checkout
- [x] 1.2 Extend `docker-compose.yml` with `api` and `web` and the health checks, ports bound to `127.0.0.1`, keeping `pnpm db:up` working (design D2). Add `cookieSecure(env)` (design D3) and use it in the session, with Vitest cases for unset + production, unset + development, `"true"`, `"false"` and invalid values (`"1"`, `"yes"`, `"TRUE "` → on). Verify that `docker compose down -v && docker compose up --build` reaches a healthy stack
- [x] 1.3 Add the committed smoke spec `apps/backoffice/e2e-docker/smoke.spec.ts`, `playwright.docker.config.ts` and a `test:docker` script (design D4). Verify by running it against the fresh compose stack, and paste the result into the PR

## 2. CI and documentation

- [ ] 2.1 Add a `docker build` step to CI. Verify that CI passes on the branch
- [x] 2.2 Add the README "For reviewers" section (one command, URL, accounts, demo script link, reset, port clash, first-build time, cookie note, shared sign-in limit, shared dev volume) and update `.env.example`. Verify that `pnpm test` and `pnpm build` pass
- [x] 2.3 Amend ADR 0001 for the reviewer-run Docker deployment (design D5). Verify that the amendment is dated and marked for owner sign-off

## Workflow follow-up
- Run `/spec-review` and `/wb-code-review`, archive (no spec deltas), open the PR.
