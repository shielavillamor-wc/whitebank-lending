# Tasks

## 1. Design notes

- [x] 1.1 Write sections 1–2 of `docs/design/design-notes.md` (title block; problem and scope with assumptions, the 746/610 score note and PRD deferrals; the F2 journey with acceptance criteria), per design D2. Verify every figure against the specs and tests
- [x] 1.2 Write sections 3–5: the system view diagram, the lifecycle state diagram taken from the code's statuses with the records table, and the security boundaries table. Verify the statuses against `packages/core` and the guard and service locations against the code
- [x] 1.3 Write sections 6–7 and the references: three technical decisions with alternatives, rationale, trade-offs, risks and reconsideration; then the limitations and next steps. The concurrency limitations come from the Risks sections of every archived design under `openspec/changes/archive/`. Verify against ADRs 0002–0004 and those Risks sections

## 2. AI evidence

- [x] 2.1 Write `docs/design/ai-evidence.md` per design D3: the workflow diagram, the six points, and the evidence-link table of bare links and IDs, at most 500 words in all except the Mermaid source. Verify that every commit, PR and test it cites exists, and that every claim points to the repo or a PR description (the limits section names what rests on PR descriptions)

## 3. Consistency, length and owner review

- [x] 3.1 Run the D4 checks: paths and test names exist, figures match, the PR numbers agree with `git log --merges`, `wc -w` of the AI evidence without its Mermaid block is at most 500, and the design notes print to 4–6 A4 body pages with the fixed print style, with the Mermaid diagrams parsing
- [x] 3.2 Link both documents from the README's "For reviewers", and bring `docs/roadmap.md` up to date (every change merged, the submission checklist, open owner items). Verify that the links resolve
- [x] 3.3 Owner review, before the PR is opened: the owner reads both documents and confirms the author line, every "owner decision" statement, the tool disclosure, and the PRD `LND-*` IDs in the deferrals (the PRD is not in the repo). Verify by the owner's reply in the session

## Workflow follow-up
- Run `/spec-review` and `/wb-code-review` (docs consistency), archive (no spec deltas), and open the PR with the word and page counts.
