# Proposal

## Why

The submission needs two written deliverables besides the app and the video (Program Mechanics, "Detailed Expected Output" 2 and 3). Together they carry 15 of the 50 submitted-work points:
- "Product understanding and scope" (5);
- "Technical design and trade-offs" (7);
- "AI-assisted development controls" (5);

plus part of "Submission quality and consistency" (3), which asks for consistency across code, tests and notes. The owner chose Markdown in the repo, so the notes are versioned with the code they describe, and chose booking idempotency as the AI evidence's main example.

## What Changes

- **`docs/design/design-notes.md`: Product and Technical Design Notes.**
  - **Length:** 4–6 pages, excluding the title and references.
  - **Sections:** the seven the Program Mechanics require, in their order:
    1. problem and scope, with explicit deferrals against the PRD;
    2. one referred-loan journey (F2) across roles, with testable acceptance criteria;
    3. a system view diagram;
    4. an application lifecycle (state diagram plus the records each step creates);
    5. security boundaries, saying where each check is enforced;
    6. three technical decisions, each with alternatives, rationale, trade-offs, risks and what would cause reconsideration;
    7. limitations and next steps.
  - **Assumptions:** the notes record the assumptions the brief requires, including why the scores are 746 and 610 rather than the PRD's 742 and 612.
  - **Concurrency:** the notes document the concurrency limitations, as Engineering Standard 5 requires.
- **`docs/design/ai-evidence.md`: AI-Assisted Development and Verification Evidence.**
  - **Length:** one workflow diagram and at most 500 words.
  - **Content:** it covers the six required points:
    - the task and the context given to Claude;
    - one meaningful AI output that was reviewed (booking and disbursement idempotency);
    - how it was verified;
    - the corrections and risk checks;
    - which decisions the owner made;
    - the tools used and the limits of the evidence.
  - **Traceability:** every claim points to a commit, PR, test or ADR that a reviewer can open.
- **README and roadmap:**
  - the README links both documents from "For reviewers";
  - `docs/roadmap.md` is brought up to date: every change merged, the submission checklist, and the open owner items (reviewer access, the video).

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. This is documentation only, so `skip_specs: true`.

## Impact

- **Files:** `docs/design/design-notes.md`, `docs/design/ai-evidence.md`, `README.md`, `docs/roadmap.md`. No code changes.
- **Out of scope:**
  - the video, which the owner records using the README demo script;
  - repo visibility and reviewer access, which are owner actions listed in the roadmap;
  - submitting the form.
- **Assumptions:**
  - **"Page":** one A4 page of the rendered Markdown, diagrams included, printed with fixed margins and font size (design D4). Page breaks separate the title block and references from the body.
  - **The 500 words** count every word of the AI evidence except the Mermaid source. That includes headings and the evidence-link table, which is kept to bare links and IDs.
- **Owner review:** both documents make statements in the owner's name:
  - the author line;
  - every "owner decision";
  - the tool disclosure;
  - the PRD `LND-*` IDs, which only the owner can check, because the PRD is not in the repo.
  
  The owner confirms them as a tracked task before the PR is opened.
- **Traceability:** Program Mechanics deliverables 2 and 3; Engineering Standards 2, 5 and 8 (documented rounding, concurrency limitations, transparency); the brief's note that the design notes must explain the score difference.
