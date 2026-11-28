---
name: spec-review
description: Check the current diff against its OpenSpec change (proposal, tasks, spec deltas) and run openspec validate. Use after applying a change, before code review.
---
1. Identify the active change under `openspec/changes/` (ask if more than one is in progress).
2. Run `pnpm exec openspec validate <id> --strict` and report failures.
3. Read `git diff main...HEAD` (plus uncommitted changes) and, for each requirement/scenario in the spec deltas, find the implementing code and the test that covers it. Report any scenario without a test or code.
4. Report code in the diff that no task or scenario asked for.
5. Confirm every task in `tasks.md` is checked only if its code and test exist.
Output: a table `scenario | code | test | status`, then a list of gaps. Repeat until clean.
