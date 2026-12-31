# Loop harness

How work flows through this repo when coding agents execute it. The quality
gate (`docs/loopwright/quality-gate.md`) is the enforcement half; this is the
execution half. The opinions both halves serve are stated in
`docs/loopwright/principles.md`.

## Flow

```
RFC issue (label: rfc)
  │  human writes the initial deliberation
  │  /grill-rfc <N> — agent interrogates, then:
  │    architect phase → boundary ledger, boundary-reviewer checks the
  │                      extraction, mermaid per seam posted as ONE issue
  │                      comment for visual approval (never the body)
  │    rewrites the body as the refined RFC (original kept as a comment)
  │    drafts sub-issues as files → set-reviewer (whole set) → N
  │      sub-issue-reviewers (one draft each, parallel) → your approval,
  │      shown as waves (each draft has its paths and areas)
  │    creates the sub-issues with native parent + blocked-by edges
  ▼
Task sub-issue (label: task)
  │  /execute-issue <N> — accepts a task OR the RFC itself. The coordinator
  │  registers the tasks on the ledger, and `loop next` says what starts:
  │  blockers merged, paths apart, room under loop.maxParallel. The author
  │  is shown the wave and asked nothing.
  │  RFC with >1 sub-issue or any blocked-by edge → feature branch
  │  (feat/rfc-<N>-<slug>): task PRs target it ("Part of #task"), and the
  │  feature branch becomes ONE draft PR to the default branch carrying
  │  every "Closes".
  │  Per task, a lead in a worktree of its own, every agent opened by a
  │  dispatch (persona, then a brief) that comes back in one of four ways:
  │    planner agent (Opus)  → docs/specs/issue-<N>.md, committed
  │    coder agents (Sonnet) → one fresh agent per plan step, strict TDD,
  │                            one commit per step
  │    reviewer agent (Opus) → fresh context, read-only; one per area
  │                            that the diff touches
  │  → draft PR (Closes #N, or Part of #N into a feature branch)
  ▼
Draft PR
  │  /loop /babysit-pr <PR> — orchestrator ticks:
  │    every push        → verdict on the pushed commit: local, CI or both
  │    quality gate red  → dispatch coder fixes, push
  │    gate green, draft → `loop ready` at 0, then promote to ready (starts
  │                        the Claude review, if on)
  │    review findings   → fix or reply with reasons, never ignore
  │    fixes, no review  → reviewer agent reads what they changed
  │    all settled       → CI verdict on the head, if verdict.ci asks for one
  │    merged            → ledger, close the task, `loop next`: next wave
  ▼
Ready PR, gate green, reviews addressed → merge
```

## Mechanics

- **Base branch**: the ledger of an RFC records the branch its PRs go into
  (`base`), read from the repo and never assumed. A task outside a
  feature-branch RFC branches from the default branch. A task inside one
  branches from `feat/rfc-<N>-<slug>` and its PR targets it. Branch naming:
  `task/<N>-<slug>`.
- **The ledger** is `~/.loopwright/ledgers/<owner>/<repo>/rfc-<N>.jsonl`, written
  only through `loop ledger`, which refuses what is not proven. A fresh session
  reads `loop status --rfc <N>` and dispatches nothing that is finished. Each
  dispatch prompt carries what the ledger knows of the work: the base branch,
  the findings and unmet criteria that a review asked for, the step under
  review, the rulings. A blocker that was closed without a merge keeps what
  waits for it waiting, until the person's words are recorded with
  `loop ledger force`.
- **Closing keywords only fire on the default branch**: task PRs against a
  feature branch say `Part of #<task>`, and the babysit loop closes the task
  issue explicitly when its PR merges into the feature branch. "Unblocked"
  therefore always means the same thing: all blocker issues merged. The
  feature→main PR carries `Closes #<RFC>`.
- **Draft until ready**: PRs open as drafts. The quality gate runs on drafts
  (cheap, mechanical signal for the babysitting loop); the Claude review
  workflow skips drafts, and only runs in a repo that turned it on.
- **The Claude review in CI is off by default**, because every review spends
  Actions minutes. To turn it on, for each push to a PR that is not a draft:

  ```bash
  gh variable set CLAUDE_REVIEW --body on
  gh secret set CLAUDE_CODE_OAUTH_TOKEN
  ```

  While it is off, the `reviewer` agent is the only automatic review. It reads
  each step and the whole branch in `/execute-issue`, and the fixes pushed later
  in `/babysit-pr`. A PR opened outside the loop gets no automatic review. The
  `claude-review` check shows up as skipped, which GitHub counts as passing, so
  do not require it in branch protection.

  `install.sh` does not overwrite a workflow or a skill, so an install from
  before this keeps reviewing every push. To update it, replace the files listed
  under "Turning it on in a repo that already has loopwright" in
  `docs/loopwright/quality-gate.md`. They go together: the new workflow with the
  old `/babysit-pr` would wait for a review that never comes.
- **Where the gate runs.** Every push gets a verdict. With `verdict.local` on,
  the pre-push hook computes it on the machine that pushes, once
  `npm ci --prefix .loopwright` has run in that clone; CI computes it on
  every push of a public repo and on request (`run-gate` label) in a private
  one. `verdict.ci` names the PRs that need the CI verdict before they merge.
  Inside an RFC that is normally one PR, the feature branch into `main`. See
  `docs/loopwright/quality-gate.md`.
- **The grill phase is session-scoped.** `/grill-rfc` holds its task spine
  and its sub-issue drafts in the session that runs it: the spine is a native
  task list, the drafts are `draft-<slug>.md` files in a scratch directory,
  and neither is committed. A crashed grill restarts.
- **Architecture is scaffolding, not a spec.** The architect phase's mermaid
  lives in an RFC issue comment and never in the issue body, because
  `planner.md` reads the body via `gh issue view` and comments are not
  returned. Its consumers are the sub-issue slicing step and the human eye;
  its job ends when the sub-issues are created. Nothing downstream reads it,
  so it cannot mislead when it drifts.
- **`boundary-reviewer` is the first thing to cut.** It is the weakest of the
  three refinement agents: same input and model as the session that wrote the
  ledger, only the objective inverted. Its changelog line is the evidence — if
  it reports `no change` across three RFCs, delete it and rely on the ledger's
  mandatory reasoned exclusion list alone.

## Opinions

The opinions the loop runs on are stated once, in
`docs/loopwright/principles.md`, and this file does not restate them. Three
of them bear directly on the mechanics above:

| Opinion | The question it settles |
|---|---|
| P1 | Where loop state lives |
| P2 | What counts as "done" |
| P8 | Who may perform an irreversible action, merge included |

## Pieces

| Piece | Where |
|---|---|
| Execution agents (planner / coder / reviewer / investigator) | `.claude/agents/` |
| Refinement agents (boundary-reviewer / set-reviewer / sub-issue-reviewer) | `.claude/agents/` |
| Skills (grill-rfc / execute-issue / babysit-pr) | `.claude/skills/` |
| CLI: this repo's commands and shortcut spellings, the ledger, what may start | `.loopwright/loop/cli.mjs` |
| Specs | `docs/specs/issue-<N>.md` |
| Quality gate | `.loopwright/scripts/quality-gate.mjs`, `docs/loopwright/quality-gate.md` |
| CI | `.github/workflows/quality-gate.yml`, `claude-code-review.yml` |

Issue relationships use GitHub's native fields — no custom project fields:
`parent`/`subIssues` for RFC→task hierarchy, `blockedBy` for dependencies
(GraphQL: `addSubIssue`, `addBlockedBy`), and the `rfc`/`task` labels to type
the issues.
