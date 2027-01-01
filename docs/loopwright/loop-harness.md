# Loop harness

How work flows through this repo when coding agents execute it. The quality
gate (`docs/loopwright/quality-gate.md`) is the enforcement half; this is the
execution half. The opinions both halves serve are stated in
`docs/loopwright/principles.md`. A repo is onboarded once, before anything
below runs: `docs/loopwright/onboarding.md` says how, and has the reference of
every `loop` command. RFCs and tasks live in GitHub issues unless you choose
the Agentistics board: `docs/loopwright/tracker.md` says how, and what lives
where. The specialists open as subagents, or, if you turn it on, as visible
sessions of Agentistics: `docs/loopwright/workers.md`.

## Flow

```
Repo, once
  │  /onboard — survey, interview, a map of areas, a builder and a reviewer
  │  persona for each, one PR that the person merges (a draft only in a repo
  │  with no gate). /grill-rfc and /execute-issue stop until
  │  `loop onboard status` exits 0.
  ▼
RFC (label: rfc)
  │  human writes the initial deliberation
  │  /grill-rfc <N> — agent interrogates, then:
  │    architect phase → boundary ledger, boundary-reviewer checks the
  │                      extraction, mermaid per seam posted as ONE
  │                      comment for visual approval (never the text)
  │    rewrites the text as the refined RFC (the original is kept)
  │    drafts tasks as files → set-reviewer (whole set) → N
  │      sub-issue-reviewers (one draft each, parallel) → your approval,
  │      shown as waves (each draft has its paths and areas)
  │    creates the tasks, each with its parent RFC and its blockers
  ▼
Task (label: task)
  │  /execute-issue <N> — accepts a task OR the RFC itself. The coordinator
  │  registers the tasks on the ledger, and `loop next` says what starts:
  │  blockers merged, paths apart, room under loop.maxParallel. The author
  │  is shown the wave and asked nothing: typing the command approves the
  │  tasks, with the text they have then.
  │  `tracker start` takes the task before its worktree is made.
  │  RFC with >1 task or any blocker → feature branch (feat/rfc-<N>-<slug>),
  │  and always when the RFC's text is kept in the repo: task PRs target it,
  │  and the feature branch becomes ONE draft PR to the default branch
  │  carrying the trailer of the RFC.
  │  Per task, a lead in a worktree of its own, every agent opened by a
  │  dispatch (the persona of its area, then a brief) that comes back in one
  │  of four ways: done, needs-clarification, outside-scope or blocked:
  │    planner agent (Opus)  → docs/specs/issue-<N>.md, committed
  │    coder agents (Sonnet) → one fresh agent per plan step, strict TDD,
  │                            one commit per step
  │    reviewer agent (Opus) → fresh context, read-only; after each step,
  │                            then one per area that the branch touches
  │    investigator (Opus)   → finds the cause before a fix that is not
  │                            plain, and before a second fix of one finding
  │  → draft PR, its body carrying the line `tracker trailer` prints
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
  │    merged            → ledger, `tracker finish`, `loop next`: next wave;
  │                        after the last task, `loop audit --rfc`
  ▼
Ready PR, gate green, reviews addressed → merge
```

## Mechanics

- **Base branch**: the ledger of an RFC records the branch its PRs go into
  (`base`), read from the repo and never assumed. A task outside a
  feature-branch RFC branches from the default branch. A task inside one
  branches from `feat/rfc-<N>-<slug>` and its PR targets it. Branch naming:
  `task/<N>-<slug>`.
- **Onboarding** leaves a map, and a builder and a reviewer persona for each
  area (what it writes is in `docs/loopwright/onboarding.md`). A dispatch opens
  with the persona of the area that owns most of its paths: the reviewer persona
  for a reviewer, the builder for every other role. A dispatch with no persona
  is refused, and so is any `/grill-rfc` or `/execute-issue` run in a repo that
  is not onboarded.
- **The ledger** is `~/.loopwright/ledgers/<owner>/<repo>/rfc-<N>.jsonl`, written
  only through `loop ledger`, which refuses what is not proven. A fresh session
  reads `loop status --rfc <N>` and dispatches nothing that is finished. Each
  dispatch prompt carries what the ledger knows of the work: the base branch,
  the findings and unmet criteria that a review asked for, the step under
  review, the rulings, and, for a branch review, what the coders and the step
  reviews did not check. A blocker that was closed without a merge keeps what
  waits for it waiting, until the person's words are recorded with
  `loop ledger force`.
- **A PR names its task** with the line `tracker trailer` prints. On GitHub a
  closing keyword only fires on the default branch, so a task PR against a
  feature branch says `Part of #<task>`, and the babysit loop runs
  `tracker finish` when it merges. "Unblocked" therefore always means the same
  thing: all blockers merged. The PR from the feature branch carries the
  trailer of the RFC.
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
  Inside an RFC that is normally one PR, the feature branch into the default
  branch. See `docs/loopwright/quality-gate.md`.
- **The grill phase is session-scoped.** `/grill-rfc` holds its task spine
  and its task drafts in the session that runs it: the spine is a native
  task list, the drafts are `draft-<slug>.md` files in a scratch directory,
  and neither is committed. A crashed grill restarts.
- **Architecture is scaffolding, not a spec.** The architect phase's mermaid
  lives in a comment on the RFC and never in its text, because
  `planner.md` reads the text via `tracker text` and comments are not
  printed. Its consumers are the task slicing step and the human eye;
  its job ends when the tasks are created. Nothing downstream reads it,
  so it cannot mislead when it drifts.
- **`boundary-reviewer` is the first thing to cut.** It is the weakest of the
  three refinement agents: same input and model as the session that wrote the
  ledger, only the objective inverted. Its changelog line is the evidence — if
  it reports `no change` across three RFCs, delete it and rely on the ledger's
  mandatory reasoned exclusion list alone.

## Opinions

The opinions the loop runs on are stated once, in
`docs/loopwright/principles.md`, and this file does not restate them. Five
of them bear directly on the mechanics above:

| Opinion | The question it settles |
|---|---|
| P1 | Where loop state lives |
| P2 | What counts as "done" |
| P8 | Who may perform an irreversible action, merge included |
| P13 | Who knows what may run together and what is finished: the ledger, not the agent that directs |
| P14 | Where the facts of a repo live: in the repo, by its onboarding, never in a shipped agent |

## Pieces

| Piece | Where |
|---|---|
| Execution agents (planner / coder / reviewer / investigator) | `.claude/agents/` |
| Onboarding agents (area-mapper / persona-writer) | `.claude/agents/` |
| Refinement agents (boundary-reviewer / set-reviewer / sub-issue-reviewer) | `.claude/agents/` |
| Skills (onboard / grill-rfc / execute-issue / babysit-pr) | `.claude/skills/` |
| CLI: onboarding, this repo's commands and shortcut spellings, the ledger, what may start. Every command is in `docs/loopwright/onboarding.md` | `.loopwright/loop/cli.mjs` |
| CLI: where RFCs and tasks live. It lists its commands, and `docs/loopwright/tracker.md` follows them | `.loopwright/tracker/cli.mjs` |
| Map and personas of this repo | `.loopwright/map.yml`, `.loopwright/onboarding.yml`, `.loopwright/personas/` |
| Specs | `docs/specs/issue-<N>.md` |
| Quality gate | `.loopwright/scripts/quality-gate.mjs`, `docs/loopwright/quality-gate.md` |
| CI | `.github/workflows/quality-gate.yml`, `claude-code-review.yml` |

The skills reach RFCs and tasks only through `node .loopwright/tracker/cli.mjs`,
so they work the same on GitHub issues and on the board. Choosing between them
is in `docs/loopwright/tracker.md`. They open each agent through one step, so
they work the same with subagents and with workers: `docs/loopwright/workers.md`.
