---
name: babysit-pr
description: Babysit one or more open task PRs until they are ready to merge - watch the quality gate and reviews, dispatch coder agents to fix findings, promote draft to ready when the gate is green. Designed to run under /loop (each invocation is one tick). Usage - /babysit-pr <pr-number> [<pr-number> ...].
---

# Babysit PRs

The arguments are PR numbers opened by `/execute-issue` — usually one, or
several sibling task PRs from the same RFC. Each invocation is one tick of
the loop: for **each listed PR**, read its current state and apply the rule
table below once, then report and (if running under `/loop`) schedule the
next tick to match the soonest thing you are waiting for — CI runs take
minutes, so do not poll every 60s. A PR that reaches a terminal rule (1 or 7)
leaves the list; the loop stops when the list is empty.

## Read the state

```bash
gh pr view <N> --json state,isDraft,headRefName,baseRefName,mergeable,statusCheckRollup,reviewDecision,url
gh pr checks <N>
gh pr view <N> --comments   # quality-gate sticky comment + Claude review, when it is on
```

### Find the verdict

A verdict belongs to one commit. Read both kinds on the PR's **current head**,
never on an older commit:

```bash
SHA=$(gh pr view <N> --json headRefOid -q .headRefOid)
gh api "repos/{owner}/{repo}/commits/$SHA/check-runs?check_name=Quality%20gate" \
  --jq '.check_runs[] | "CI: \(.status) \(.conclusion)"'
gh api "repos/{owner}/{repo}/commits/$SHA/status" \
  --jq '.statuses[] | select(.context == "Quality gate (local)") | "local: \(.state)"'
node -p "JSON.parse(fs.readFileSync('.loopwright/config.json')).verdict?.ci ?? 'every-push'"
```

- **CI verdict**: the `Quality gate` check, with conclusion `success` or
  `failure`. Where both kinds exist, this one decides.
- **Local verdict**: the `Quality gate (local)` status that the pre-push hook
  publishes. It counts as the gate in every rule below except rule 7, which
  says when CI is needed too.
- **Neither** → the PR has no verdict, and no verdict is not a green one. A
  skipped check whose name starts with `'Gate not requested` is not a verdict
  either. Check out the head, run `node .loopwright/scripts/local-gate.mjs`, and read again.
  If it cannot publish from here (some cloud sessions may not write commit
  statuses), ask CI instead by adding the `run-gate` label.

Never write either status by hand, and never push with `--no-verify`: a
verdict nobody computed is a green build that was bought.

## Act — first matching rule wins

1. **PR merged or closed** → if it merged into a feature branch, close its
   task issue explicitly — closing keywords only fire on the default branch:
   `gh issue close <task> -c "done in #<pr>, merged into <feature-branch>"`.
   This is what unblocks dependent tasks. Report the outcome and drop this
   PR from the list.
2. **Checks still running** → no action. Wait roughly one CI duration.
3. **Quality gate red** → every blocker is listed with `file:line` in the
   sticky PR comment and the `quality-reports-*` artifact for a CI verdict, and
   in `.loopwright/reports/quality-gate.json` for a local one (run
   `node .loopwright/scripts/local-gate.mjs` if it is gone). Check out the branch,
   dispatch a **coder** agent per blocker (or one agent for related
   blockers), verify locally with
   `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`,
   push. Never "fix" a blocker with one of the seven acts that buy a green
   build (`node .loopwright/loop/cli.mjs shortcuts` lists them and how this
   repo spells them). A spelling that the gate does not measure is just as
   forbidden.
   `.loopwright/baseline.json` is different: the gate does not
   catch a deleted or edited baseline (it just evaluates as a fresh NEW
   baseline and passes) — that edit is guarded by the pre-commit hook and by
   human review instead. The gate does record baseline provenance, but a PR
   that regenerates the baseline must justify it explicitly in the
   description; treat an unexplained baseline change as a red flag on review.
4. **Gate green and PR is draft** → promote it only with both: the gate green
   on the head, **and** `node .loopwright/loop/cli.mjs ready --rfc <RFC> --task <task>`
   at exit 0, run in the worktree of the task with the head checked out. A PR
   is a task's when its body has `Part of #<N>` **or** its branch is
   `task/<N>-...`: `<N>` is the task. The RFC is the `Parent RFC: #<N>` line
   at the top of the task issue. The gate says nothing of `ready` and `ready`
   says nothing of the gate, so a green gate with `ready` refused leaves the PR
   a draft. Each `REFUSED ready:` line is a thing to do: dispatch the review
   that is missing, or the fix of what a review asked for. When the task is
   not registered, `ready` refuses: the PR stays a draft. Then `gh pr ready <N>`.
   In a repo that turned the Claude review on, this starts the `claude-review`
   check within a minute, and rule 2 waits for it. On a ready PR, a check that
   is skipped or absent means the review is off: do not wait for it.
   - **The body.** `node .loopwright/loop/cli.mjs pr-body --rfc <RFC> --task <task>`
     prints the criteria, the rulings and what was not checked between
     `<!-- loop pr-body -->` and `<!-- /loop pr-body -->`. Put that block in the
     PR body in place of the one that an earlier run put there, or at the end
     when there is none. Never replace the rest of the body, `Part of #<N>`
     above all. Paste nothing when the output has no such block: for a task
     that is not registered it is one sentence.
   - **No gate** (`node .loopwright/loop/cli.mjs commands` says that this repo
     has no gate): there is no verdict, so this rule is never met and the PR
     stays a draft. Say why in a comment on the PR, and keep the block above in
     its body, so that a person can judge it.
   - A PR that is no task's, with neither `Part of #<N>` nor a `task/<N>-...`
     branch, such as a feature branch into the default branch, has no `ready`
     to run: it is promoted on the gate alone.
5. **Unaddressed review findings** (Claude review or human) → triage each:
   - Real problem → dispatch a coder fix, push, reply to the comment with
     what changed.
   - Disagree → reply explaining why, with evidence. Never silently ignore a
     finding, and never change code just to appease a review you believe is
     wrong.
6. **This loop pushed fixes nobody else has read**, because no `claude-review`
   succeeded on the current head (it is off, or it failed) → dispatch a fresh
   **reviewer** agent on those fix commits only, with the spec path (the RFC
   body, for a feature→main PR) and the answers already given to earlier
   findings. Post its result as a PR comment that names the commit it read. The
   next round starts after that commit, and there is none while it is the head.
   Only blocker and major findings go through rule 5. After two rounds, stop
   and report what is still open to the user.
7. **Gate green, not draft, reviews addressed** → first settle whether this
   PR needs a CI verdict on its head. It does when `verdict.ci` is
   `default-branch` and the PR targets the default branch, or when somebody
   asked for one with the `run-gate` label. (`every-push` means CI already ran.)
   - **Needed and missing** → ask for it, once per head, and wait:
     `gh pr edit <N> --remove-label run-gate; gh pr edit <N> --add-label run-gate`.
     This comes last on purpose, so that a PR costs one CI run and not one per
     fix.
   - **CI could not start** (the job failed with no steps, and its annotation
     talks about payments or a spending limit) → the Actions quota is gone.
     Do not ask again. The local verdict stands in: comment on the PR that it
     is ready on a local verdict only and why, and say the same in the report.
     If branch protection still requires the CI check, only an admin can merge
     it, and that is the user's call.
   - **Not needed, or green** → the PR is ready. Report it as mergeable with a
     one-paragraph summary that names the verdict it stands on (CI or local),
     and drop it from the list. **Merging is the user's decision — never merge.**

## Invariants

- The quality gate is the only source of truth for "done", on the PR's current
  head. Never regenerate
  the baseline, never edit gate config, never override a red verdict.
- Every push happens on the task branch; never commit to main or the feature
  base directly.
- If the same blocker survives two fix attempts, stop and report to the user
  instead of burning more attempts — the plan may be wrong, not the code.
