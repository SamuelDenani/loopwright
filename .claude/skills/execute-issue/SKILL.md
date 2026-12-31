---
name: execute-issue
description: Execute a task sub-issue or a whole RFC, wave after wave. The CLI keeps the ledger and says what may start; a lead per task plans (planner), builds step by step with TDD (coder), has each area reviewed (reviewer) and opens a draft PR. You are the coordinator. Usage - /execute-issue <issue-number>.
---

# Execute an issue

The argument is a `task` sub-issue or an `rfc` issue. Two levels run it:

- The **coordinator** is the session that runs `/execute-issue <RFC>`: it
  registers the tasks, starts waves, answers questions, records, and talks to
  the person. It writes no code and reviews none.
- A **task lead** runs sections 4 to 10 for one task, in a worktree of its own,
  and answers only to the coordinator.

With one task, one session plays both. Where the host does not let an agent
open agents, the coordinator plays every lead: it opens the dispatches of the
running tasks side by side, and the ledger keeps them apart.

Every command exits 0 (fine), 1 (refused: the `REFUSED` lines say what to fix,
and nothing was written) or 2 (could not run: report the error and stop). A wave
runs without asking the person anything. Stop for a destructive, irreversible or
security-sensitive action, and for what changes the product and the RFC, the map
and the code do not settle.

## 0. Onboarding

Before any work, ask whether this repo was onboarded:

```bash
node .loopwright/loop/cli.mjs onboard status
```

- Exit 0: go on.
- Exit 1: say what `status` lists as missing, and start `/onboard`. Do nothing
  of this skill until it is complete.
- Exit 2: report the error and stop.

## 1. Resolve the argument, then read the ledger

Put the query in a temp file and use `-F query=@file`: inline quoting breaks in fish.

```bash
gh api graphql -F query='query { repository(owner:"<owner>", name:"<repo>") { issue(number:<N>) {
  title body url labels(first:10){nodes{name}}
  parent { number title } blockedBy(first:10) { nodes { number state } }
  subIssues(first:30) { nodes { number title state body labels(first:10){nodes{name}}
    blockedBy(first:10) { nodes { number state } } } }
} } }'
```

`rfc` label: the RFC is `<N>`. `task` label: the RFC is its `parent`, and this run
is that one task. Neither, or a `task` with no parent: stop and report.

With `verdict.local` true in `.loopwright/config.json`, `git config core.hooksPath`
has to print `.githooks` before anything is pushed, or a push leaves with no
verdict. Nothing printed: run `npm ci --prefix .loopwright`. Another folder whose
pre-push does not call `.githooks/pre-push`: leave it, run
`node .loopwright/scripts/local-gate.mjs` after each push, and say so in the PR.

```bash
node .loopwright/loop/cli.mjs status --rfc <RFC>
```

What is merged or closed is finished and off the table. That is the whole of
resuming, after a compaction or in a fresh session. A dispatch still open from a
session that ended is made again with `--reason` (section 4), a question that
waits is answered (section 5), and a task with nothing open goes on from its
last round.

## 2. Register the tasks

Skip when `status` already lists every open sub-issue. Otherwise record the
approved set, which `/grill-rfc` wrote into the issues: `paths` from the `Paths:`
line, `criteria` from the `**A<n>**` lines, `blockedBy` from the native edges.

```json
{ "base": "<branch>", "tasks": [{ "id": 61, "title": "...", "paths": ["dir/**"], "blockedBy": [60],
  "criteria": [{ "id": "A1", "action": "...", "effect": "...", "check": "..." }] }] }
```

`base` is the branch that task PRs go into: the feature branch
`feat/rfc-<RFC>-<slug>` with several tasks or an edge (create it from the default
branch and push it, when it is not there), else the default branch. Read that one
with `git symbolic-ref --short refs/remotes/origin/HEAD` (without `origin/`), else
`gh repo view --json defaultBranchRef`, else the one local branch, else ask the
person. Never assume `main`.

```bash
node .loopwright/loop/cli.mjs ledger tasks --rfc <RFC> --input <file>
```

A sub-issue that is already closed (a blocker too) is registered, then recorded
with `node .loopwright/loop/cli.mjs ledger merged --rfc <RFC> --input <file>`
(`{ "task", "pr", "commit" }`), so that what it blocks is free. `/execute-issue <task>` with no ledger registers that task alone, under its
RFC.

## 3. A wave

```bash
node .loopwright/loop/cli.mjs next --rfc <RFC>
```

The person is asked nothing: show them the wave, what starts and what waits and
for what. A task that waits starts only with the person's own words, recorded
with `node .loopwright/loop/cli.mjs ledger force --rfc <RFC> --input <file>`
(`{ "task", "over", "said" }`); never write them for them.

For each task that starts, make its worktree and start its lead with the task, the
RFC and the base. Keep one native task (TaskCreate) per task and plan step: the
person's view, while `status` is the record.

```bash
git fetch origin
git worktree add <folder outside the checkout> -b task/<N>-<slug> origin/<base>
npm ci --prefix .loopwright    # in the worktree, once
```

With no remote, branch from `<base>`. A lead stops and reports if `next` lists its
task under `Waits` or its worktree is not clean. When a task has merged into a
feature branch and no PR leaves it, open one as a draft with `Closes #<RFC>`, a
draft until every sub-issue is merged.

## 4. A dispatch

Every agent is opened this way, in the worktree of the task. The brief is JSON (a
coder has `step` or `fix`, a reviewer `reviews`, `diff` and `scope`):

```json
{ "role": "coder", "task": 61, "title": "...", "step": { "n": 1, "of": 3, "text": "..." },
  "paths": ["dir/**"], "readFirst": ["docs/specs/issue-<N>.md"],
  "criteria": [{ "id": "A1", "action": "...", "effect": "...", "check": "..." }],
  "outside": ["..."], "done": "..." }
```

```bash
node .loopwright/loop/cli.mjs ledger dispatch --rfc <RFC> --input <brief file>
```

- Exit 1: the lines name every gap. Fix the brief and run it again.
- Exit 0: it prints `id`, `prompt`, `model` and `label`. Open the generic agent of
  the role (`planner`, `coder` or `reviewer`) with the text of the prompt file,
  whole and unchanged, as its prompt, that `model`, and that `label` as its
  description.
- Work that is open or finished is refused until `--reason <why>`: give one only
  when its agent is gone, or a review or the person asks for it again.

When the agent ends, put its last message, whole, in a file:

```bash
node .loopwright/loop/cli.mjs ledger return --rfc <RFC> --dispatch <id> --input <message file>
```

Exit 1: the `REFUSED` lines go back to the same agent, at most twice. Then the
task stops and the person is told which dispatch and which lines.

## 5. The four ways back

- `done`: go on.
- `needs-clarification`: answer what the RFC, the map or the code settles. Record
  it with `node .loopwright/loop/cli.mjs ledger ruling --rfc <RFC> --input <file>`
  (`{ "task", "dispatch", "question", "decision", "by", "costIfWrong" }`, `by`
  being `coordinator`), then dispatch again with the answer in the brief. What
  changes the product goes to the person, recorded with `by` as `author`.
- `outside-scope`: the work goes to the task or the area that owns it, never into
  this one in silence. Record a ruling that says where.
- `blocked`: what it waits for is on the ledger, and the task stops there.

## 6. Plan

Dispatch the **planner**. It writes `docs/specs/issue-<N>.md` and returns `spec`
and `paths`. Read the plan once before you accept it, for steps that contradict
each other or the criteria, mandate what the gate treats as a defect, or touch
files that an earlier step creates; push back on what you find.

```bash
node .loopwright/loop/cli.mjs paths --rfc <RFC> --task <N>
```

Exit 1: the task waits for what the line names. Stop, and run `paths` again when
that one has merged. Exit 0: commit the spec (`docs: add spec for #<N>`) and link
it on the issue with `gh issue comment`.

## 7. Implement, step by step

For each step of the plan, in order:

1. Note `git rev-parse HEAD`, then dispatch a fresh **coder** with the `step`. A
   fix of a finding in a step is the same `step` again; `fix` is for what belongs
   to no step.
2. Check it yourself: the step's verification command, then those of
   `node .loopwright/loop/cli.mjs commands`.
3. Dispatch the **reviewer** with `scope: step`, `reviews` the coder's id and
   `diff` the range (`git diff <noted commit>..HEAD`).
4. A failed check or a blocker or major finding is a round: a coder with the same
   `step`, your check, a review of the fix. Five at most; from the fourth the coder
   is fresh and more capable (`model` with `modelReason`). At the cap, rule on each
   open finding: park it, or, if it shows a defect in the plan, rule on the
   correction and carry it into the next step. A minor finding is ruled deferred.

## 8. Gate, paths, and the review of the branch

With a gate, run
`node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`
and fix with a `fix` coder until it is green; `.loopwright/reports/quality-gate.json`
has each blocker with `file:line`. With none, `commands` says so.

```bash
node .loopwright/loop/cli.mjs paths --rfc <RFC> --task <N> --diff
node .loopwright/loop/cli.mjs ready --rfc <RFC> --task <N>
```

- `paths --diff` exit 1: the branch collides with a task. It waits, updates onto
  the merged base (`git fetch origin`, `git merge origin/<base>`), regenerates what
  the lines say to regenerate, and is reviewed again.
- `ready` names each area that the diff touches and has no review of this commit,
  `rest` too. The task's own spec (`docs/specs/issue-<N>.md`) is no area's file:
  nobody reviews it, and each reviewer reads it (`readFirst`). Dispatch one
  **reviewer** per area, all at the same time, each with `scope: branch`, `area`,
  `reviews` the ids of the task's coder dispatches and the paths of that area in
  the diff. Together they answer every criterion: give each the criteria its part
  bears on.
- Findings: ONE coder dispatch for the whole list, the gate again, the reviews
  again. `ready` at exit 0 ends this section.

## 9. The draft PR

The push runs the whole gate when `verdict.local` is true: commit everything
first, give it a timeout as long as the gate, and do not background it. A push
refused for having no verdict is fixed by removing its cause, never with
`--no-verify`.

```bash
node .loopwright/loop/cli.mjs pr-body --rfc <RFC> --task <N>
git push -u origin task/<N>-<slug>
gh pr create --draft --base <base> --title "<type>: <task title> (#<N>)" --body-file <body file>
```

`pr-body` prints a block: the body file holds what and why (from the spec), the
plan, the issue link (`Closes #<N>` when `<base>` is the default branch, `Part of
#<N>` when it is a feature branch) and that block, markers included. The PR stays
a draft. Nothing merges here.

## 10. Start babysitting

Invoke the `loop` skill with `/babysit-pr <pr-number>`, with no interval, and
report the PR, the base, the gate, and what waits and for what. A merge starts the
next wave by itself.
