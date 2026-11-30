# Tasks

## 1. Hosting config

- [x] 1.1 Add `scripts/render-start.sh`, POSIX `sh`, run as `sh /app/scripts/render-start.sh` (design D1). Verify that it passes `sh -n`, and that a local single-container run (`-p 127.0.0.1:3000:10000`, `PORT=10000`) reaches a healthy `/login`. Kill the API process and check that the container exits non-zero
- [x] 1.2 Add `render.yaml`: the free Postgres 16 database and the free Docker web service in `singapore`, with `dockerCommand: sh /app/scripts/render-start.sh`, `healthCheckPath: /login` and the `envVars` of design D3. Verify that it parses as YAML and that every variable in D3 is present
- [x] 1.3 Run the committed Docker smoke spec (F1 end to end) against the local single container. Verify that it passes

## 2. Documentation

- [ ] 2.1 README "For reviewers": a "Hosted demo" part first (URL, accounts, the shared-data and sleep notes), then the existing Docker instructions. Add a "Hosting on Render" note for the owner (blueprint steps, how to reset the data). Verify that the links resolve
- [ ] 2.2 ADR 0001 amendment 2 (design D6), dated and marked for owner sign-off
- [ ] 2.3 Design notes: Deployment assumption and Hosting limitation (D6); re-render the submission PDF. Verify that the design notes still take at most 6 pages
- [ ] 2.4 Roadmap: add change 9 and update deliverable 1

## 3. Live check (after the owner merges and applies the blueprint)

- [ ] 3.1 Run the live checks of the design's Verification section against the Render URL, without creating data. Put the URL in the README in a follow-up commit, if it wasn't known before the merge

## Workflow follow-up
- Run `/spec-review` and `/wb-code-review`, archive (no spec deltas), and open the PR.
