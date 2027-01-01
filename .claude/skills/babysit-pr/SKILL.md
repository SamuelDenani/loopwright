---
name: babysit-pr
description: Babysit one or more open task PRs until they are ready to merge - watch the quality gate and reviews, dispatch coder agents to fix findings, promote draft to ready when the gate is green. Designed to run under /loop. Usage - /babysit-pr <pr-number> [<pr-number> ...] [--workers <value>].
---

# Babysit PRs

The arguments are PR numbers opened by `/execute-issue`, one or several sibling
task PRs. Each invocation is one tick: for **each listed PR**, read its state and
apply the rule table once, then report and (under `/loop`) schedule the next tick
for the soonest thing you wait on; CI takes minutes, so never poll every 60s. A PR
that reaches a terminal rule (1 or 7) leaves the list; the loop stops when it is
empty. At the start, tell the person the line that says which tracker is in use and `<owner>/<repo>`, the value of the second line it prints
(`repository: <owner>/<repo>`), which every `gh` call of this skill names:
`node .loopwright/tracker/cli.mjs which`, and the line of `node .loopwright/loop/cli.mjs worker check`
(`--workers <value>` when the person gave one; exit 1: say what it printed and stop).
`--workers <value>` may follow the PR numbers: it is an argument of the skill. Every agent
below is opened as section 4 of `/execute-issue` says, and a dispatch that is open is looked up first as the Resuming part of section 4 of `/execute-issue` says. A `tracker` command exits 3 when the
tracker could not be asked: `which` and `text` say what they printed and stop;
`renew`, `release` and `reconcile` say it once, and the tick goes on (the audit
lines still reach the person); `comment`, `block`, `pr` and `finish` say "queued"
and exit 0: go on. `<N>` is a `ref` of the tracker; `#<N>` is `#61` for a whole
number, else the `ref` as it is. With `docs/rfcs/` holding the RFC's text, this
checkout is on the RFC's feature branch, up to date with origin (`text` says so
at exit 1 otherwise).

## Read the state

```bash
gh pr view <N> --repo <owner>/<repo> --json state,isDraft,headRefName,baseRefName,mergeable,statusCheckRollup,reviewDecision,url
gh pr checks <N> --repo <owner>/<repo>
gh pr view <N> --repo <owner>/<repo> --comments   # quality-gate sticky comment + Claude review, when it is on
```

### Find the verdict

A verdict belongs to one commit. Read both kinds on the PR's **current head**:

```bash
SHA=$(gh pr view <N> --repo <owner>/<repo> --json headRefOid -q .headRefOid)
gh api "repos/<owner>/<repo>/commits/$SHA/check-runs?check_name=Quality%20gate" \
  --jq '.check_runs[] | "CI: \(.status) \(.conclusion)"'
gh api "repos/<owner>/<repo>/commits/$SHA/status" \
  --jq '.statuses[] | select(.context == "Quality gate (local)") | "local: \(.state)"'
node -p "JSON.parse(fs.readFileSync('.loopwright/config.json')).verdict?.ci ?? 'every-push'"
```

- **CI verdict**: the `Quality gate` check, `success` or `failure`. Where both
  kinds exist, this one decides.
- **Local verdict**: the `Quality gate (local)` status that the pre-push hook
  publishes. It is the gate in every rule below but 7, which says when CI is
  needed too.
- **Neither** → no verdict, and no verdict is not a green one; nor is a skipped
  check named `'Gate not requested...`. Check out the head, run
  `node .loopwright/scripts/local-gate.mjs`, and read again. If it cannot publish
  from here (a cloud session may not write commit statuses), add the `run-gate`
  label to ask CI.

Never write either status by hand or push with `--no-verify`: a verdict nobody
computed is a green build that was bought.

A PR is a task's when its branch is `task/<N>-...` or its body has every line that
`node .loopwright/tracker/cli.mjs trailer <N> --base <base>` prints for its base:
`<N>` is the task, and its RFC is the `Parent RFC:` line that
`node .loopwright/tracker/cli.mjs text <N>` prints, registered first by section 2 of
`/execute-issue` if it has no ledger. A PR on `feat/rfc-<RFC>-...` is the RFC's own
PR, no task's. Any other PR has none. Before it dispatches anything on a task, register the tasks again as section 2 of `/execute-issue` says. Any dispatch may be refused for a task with no approval of its current text: ask the person and record it as that section says; with nobody there (under `/loop`), report the task as waiting for the person and do not ask again on each tick. On each tick,
`node .loopwright/tracker/cli.mjs renew <RFC>` for the RFC of a task's PR, as in
section 4 of `/execute-issue`.

## Act — first matching rule wins

1. **PR merged or closed** → report the outcome and drop the PR from the list.
   For a task's PR, first:
   - **Merged**: `node .loopwright/loop/cli.mjs ledger merged --rfc <RFC> --input <file>`
     with `{ "task", "pr", "commit", "files" }`: the commit is in
     `gh pr view <pr> --repo <owner>/<repo> --json mergeCommit`, and `files` are the names of the PR, from
     `gh api repos/<owner>/<repo>/pulls/<pr>/files --paginate --jq '.[] | .filename, (.previous_filename // empty)'`
     (`gh pr view <pr> --repo <owner>/<repo> --json files` stops at 100 files and has no old name of a rename).
     Then always `node .loopwright/tracker/cli.mjs finish <task> --pr <pr>`: it says "already closed" where a closing keyword did it.
     The PR of a feature branch merged into the default branch: `finish <RFC> --pr <pr>`, then
     `node .loopwright/tracker/cli.mjs release <RFC>`. The coordinator session then runs `/execute-issue <RFC>` for the next wave:
     this tick, if it is that session, else the report says so.
   - **Closed, not merged**: read what waits for it first (the tasks whose
     `waitsOn` has it, in `node .loopwright/loop/cli.mjs status --rfc <RFC> --json`),
     then `node .loopwright/loop/cli.mjs ledger closed --rfc <RFC> --input <file>`
     with `{ "task", "why" }`. Tell the person which tasks waited. They do not
     start until the person answers, with words that `ledger force` records.
   - **The last task of its RFC** (`status --rfc <RFC> --json` shows every task
     merged or closed): run `node .loopwright/loop/cli.mjs audit --rfc <RFC>` once
     and put its lines in the report to the person, with those of `node .loopwright/tracker/cli.mjs reconcile <RFC>`, run once. It never blocks, and nothing in
     it is fixed here.
2. **Checks still running** → no action; wait about one CI duration.
3. **Quality gate red** → every blocker is listed with `file:line` in the sticky
   PR comment and the `quality-reports-*` artifact (CI verdict), or in
   `.loopwright/reports/quality-gate.json` (local; run
   `node .loopwright/scripts/local-gate.mjs` if it is gone). Check out the branch. When section 4 opens the agents as sessions, do it in the task's worktree (`git worktree list`; section 3 of `/execute-issue` makes it if it is gone), never by a checkout in the main one.
   A blocker that names its own cause (a lint or type error with its line) goes
   straight to a **coder** with a `fix` per blocker (or one for related blockers),
   as in `/execute-issue` section 4: the area of the failing file leads. One whose
   cause is unknown goes to an **investigator** first, and the coder names it in
   `investigation`. Before a second fix of the same finding, always an
   **investigator**. Each fix names its `finding` as in `/execute-issue` section 7
   step 4. Verify locally with
   `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`,
   push. Never "fix" a blocker with one of the seven acts that buy a green build
   (`node .loopwright/loop/cli.mjs shortcuts` lists them, and the spellings that
   the gate does not measure are as forbidden). The gate does not catch a deleted
   or edited `.loopwright/baseline.json` (it evaluates as a fresh baseline and
   passes): the pre-commit hook and review do. A PR that regenerates it must
   justify it in the description.
4. **Draft PR, with the gate green or no gate** → with a gate, promote it only with both: the gate green
   on the head, **and** `node .loopwright/loop/cli.mjs ready --rfc <RFC> --task <task>`
   at exit 0, run in the worktree of the task with the head checked out. A task that
   is not registered stays a draft. A review that a `REFUSED ready:` line asks for
   is dispatched as in section 8 of `/execute-issue`, and the fix of what a review
   asked for as in rule 3. Then `gh pr ready <N> --repo <owner>/<repo>`, and `node .loopwright/tracker/cli.mjs pr <task> --url <url> --state ready`.
   With the Claude review turned on, this starts the `claude-review` check
   and rule 2 waits for it; skipped or absent on a ready PR, it is off.
   - **The body.** `node .loopwright/loop/cli.mjs pr-body --rfc <RFC> --task <task>`
     prints the criteria, the rulings and what was not checked between
     `<!-- loop pr-body -->` and `<!-- /loop pr-body -->`. Put that block in the
     PR body in place of an earlier one, or at the end. Never replace the rest of
     the body, every line of `trailer` above all. With no such block in the output (a task
     that is not registered), paste nothing.
   - **No gate** (`node .loopwright/loop/cli.mjs commands` says this repo has
     none): there is no verdict, so rules 3 and 7 do not apply and the PR stays a
     draft. Say why in one comment that names the short hash of the head (a hash that a comment names gets no second one), keep the block above in its
     body, tell the person what to judge (the criteria, what was not checked),
     and keep watching the PR for its merge or its close.
   - A PR that is no task's has no `ready`: the gate alone promotes it.
5. **Unaddressed review findings** (Claude review or human) → triage each:
   - Real problem → a coder `fix` as in rule 3, its `finding` as in `/execute-issue`
     section 7, push, reply with what changed.
   - Disagree → reply with why, and evidence. Never silently ignore a finding,
     and never change code to appease a review you believe is wrong.
6. **This loop pushed fixes nobody else has read**, because no `claude-review`
   succeeded on the current head (it is off, or it failed) → dispatch (and open, section 4 of `/execute-issue`) a fresh
   **reviewer** (`scope: step`, `reviews` the fix dispatches, `diff` their range)
   on those fix commits only, with the spec path (the RFC body, for a feature
   branch into the default branch) and the answers already given to earlier
   findings. Post its result as a PR comment that names the commit it read; the
   next round starts after that commit, and there is none while it is the head.
   Only blocker and major findings go through rule 5. After two rounds, stop and
   report what is open.
7. **Gate green, not draft, reviews addressed** → first settle whether this
   PR needs a CI verdict on its head. It does when `verdict.ci` is
   `default-branch` and the PR targets the default branch, or when somebody
   asked for one with the `run-gate` label. (`every-push` means CI already ran.)
   - **Needed and missing** → ask for it, once per head, and wait:
     `gh pr edit <N> --repo <owner>/<repo> --remove-label run-gate; gh pr edit <N> --repo <owner>/<repo> --add-label run-gate`.
     It comes last: one CI run per PR, not per fix.
   - **CI could not start** (the job failed with no steps, and its annotation
     talks about payments or a spending limit) → the Actions quota is gone: do
     not ask again. The local verdict stands in: comment on the PR that it is
     ready on a local verdict only and why, and say so in the report. If branch
     protection still requires the CI check, only an admin can merge it: the
     user's call.
   - **Not needed, or green** → the PR is ready: report it as mergeable, with a
     paragraph that names the verdict it stands on (CI or local).
     **Merging is the user's decision — never merge.**

## Invariants

- The quality gate is the only source of truth for "done", on the PR's current
  head. Never regenerate the baseline, edit gate config or override a red verdict.
- Every push happens on the task branch, never on the default or feature branch.
- If the same blocker survives two fix attempts, stop and report: the plan may be
  wrong, not the code.
