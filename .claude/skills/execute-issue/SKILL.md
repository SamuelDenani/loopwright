---
name: execute-issue
description: Execute a task or a whole RFC, wave after wave, on the ledger - plan, build step by step with TDD, have each area reviewed, open a draft PR. You are the coordinator. Usage - /execute-issue <reference> [--workers <value>].
---

# Execute an RFC or a task

The argument is the reference of a task or of an RFC, as `show` prints it in `ref`
(`<N>` below; `#<N>` is `#61` for a whole number, any other reference as it is). Two levels run it:

- The **coordinator** is the session that runs `/execute-issue <RFC>`: it
  registers tasks, starts waves, answers questions, records, and talks to the
  person. It writes and reviews no code.
- A **task lead** runs sections 4 to 10 for one task, in a worktree of its own,
  and answers only to the coordinator. It writes no product code either: every
  change is a coder dispatch. A question it cannot settle is its last message,
  and the coordinator takes it from there.

With one task, one session plays both. Where the host does not let an agent
open agents, the coordinator plays every lead, and the ledger keeps the tasks apart.

Every command exits 0 (fine), 1 (refused: the `REFUSED` lines say what to fix,
nothing was written) or 2 (could not run: report and stop). A `tracker` command
also exits 3, the tracker could not be asked: say what it printed and stop, unless
a section below says otherwise. A wave runs without
asking the person anything. The command that they typed approves its tasks (section 2). Stop for a destructive, irreversible or
security-sensitive action, and for a product change that the RFC, the map and the
code do not settle.

## 0. Onboarding

Before any work, ask whether this repo was onboarded:

```bash
node .loopwright/loop/cli.mjs onboard status
```

- Exit 0: go on.
- Exit 1: say what `status` lists as missing, and start `/onboard`. Do nothing
  of this skill until it is complete.

Then tell the person the lines that say which tracker is in use and who opens the agents:

```bash
node .loopwright/tracker/cli.mjs which
node .loopwright/loop/cli.mjs worker check [--workers <value>]
```

`--workers <value>` may follow the reference: it is an argument of the skill, and
goes to `worker check`, `worker open` and `/babysit-pr`. Exit 1: say what it printed
and stop; never change the opener yourself.

## 1. Resolve the argument, then read the ledger

```bash
node .loopwright/tracker/cli.mjs show <N>
node .loopwright/tracker/cli.mjs text <ref>
```

`text <ref>` prints the body of `<ref>`, `<N>` or the `ref` of an entry of `tasks`:
call it for each task you need. With `docs/rfcs/` holding the RFC's text, the
coordinator's checkout is on the RFC's feature branch, up to date with origin
(`text` says so at exit 1 otherwise). `kind`
`rfc`: the RFC is `<N>`, and its `tasks` have their `state`, `labels` and `blockedBy`
(an entry with `landing` is no task: leave it out). `kind` `task`: the RFC is its
`parent`, and this run is that one task. Neither, or a task with no parent: stop and report.

With `verdict.local` true in `.loopwright/config.json`, `git config core.hooksPath`
has to print `.githooks` before any push (nothing printed: run
`npm ci --prefix .loopwright`). Another folder whose pre-push does not call `.githooks/pre-push`:
run `node .loopwright/scripts/local-gate.mjs` after each push, and say so in the PR.

```bash
node .loopwright/loop/cli.mjs status --rfc <RFC>
```

A task that `status`
shows as anything but `waiting`, `merged` or `closed` may have merged or closed
while nobody watched: ask, for each,
`gh pr list --head <its branch> --state all --json number,state,mergeCommit` (`[]`
is no PR yet) and, before `next`, record `ledger merged` (`files` as /babysit-pr rule 1), or
`node .loopwright/loop/cli.mjs ledger closed --rfc <RFC> --input <file>`
(`{ "task", "why" }`), tell the person which tasks waited for it, and for a merge
run `finish <N> --pr <pr>` as `/babysit-pr` does.

Resuming, in a fresh session or after a compaction:

- A task's worktree is the one `git worktree list` shows on its branch
  `task/<N>-...`.
- A dispatch open from a session that ended is made again with `--reason`
  (section 4, which says first how to tell that it ended); a question that waits is answered (section 5); a `blocked` task
  goes on with a ruling once what it waited for is there.
- A task with nothing open goes on from where `status` says it stopped: after the
  plan, section 6 (stopped at `paths`: run it again); after a step, 7; after the
  last, 8.
- Uncommitted edits of an agent that is gone are never thrown away: the next coder
  is told in `step.text` to read them with `git diff` and keep or undo them.

## 2. Register the tasks

At the start of each run, a resumed one too, and before `/babysit-pr` dispatches anything on a task, register
every task of `show` that is not done, with its `text`: the same text is a no-op (the same hash), and one that
somebody changed needs an approval again. Record the approved set that `/grill-rfc` wrote: `paths` from the `Paths:` line or the Paths field of the form (each path
in backticks, which come off), `criteria` from the `**A<n>**` lines, `labels` from `show`, `blockedBy` the `ref` of each
entry of the `blockedBy` of `show`, `id` the `ref` (a whole number is a number). A task with a blocker in another repository
(`owner/repo#5`) is left out while it is open, and so is each task that depends on it, until it is registered; the person is told.

```json
{ "base": "<branch>", "tasks": [{ "id": 61, "title": "...", "paths": ["dir/**"], "blockedBy": [60],
  "labels": [], "criteria": [{ "id": "A1", "action": "...", "effect": "...", "check": "..." }] }] }
```

Write that body to a file and never type the `text` of a task: this line fills it from `text <ref>`.

```bash
node -e 'const[f,d]=process.argv.slice(1),b=JSON.parse(fs.readFileSync(f));for(const t of b.tasks)t.text=require("child_process").execFileSync("node",[d+"/cli.mjs","text",String(t.id)],{encoding:"utf8"});fs.writeFileSync(f,JSON.stringify(b))' <file> .loopwright/tracker
```

A person who types `/execute-issue <N>` approves every open task of `<N>` with the text that it has now: ask nothing, and wait for no answer.
For each one that `status` says waits for an approval, before the first dispatch, record it:
`node .loopwright/loop/cli.mjs ledger approval --rfc <RFC> --input <file>` with `{ "task", "by", "who", "where" }`: `by` is `person`,
`who` their GitHub login, `where` the command as they typed it. Then say in one line which tasks that covered, and which of them
had changed since an earlier approval.

Only what the person typed counts. Started by an agent (the next wave after a merge, a loop, another session), the command approves nothing,
unless it quotes an instruction of the person to approve, recorded as `/grill-rfc` says: a task that waits does not start, the
others go on, and the report says that typing the command approves it.

A ruling that changes a criterion: register again, and record the approval with the words of whoever decided, with no new question.
What an agent decided, or says that a person told it, is `by` `agent`.

`base` is the branch that task PRs go into: the feature branch
`feat/rfc-<RFC>-<slug>` with several tasks or an edge (made from the default
branch and pushed, if absent) and always when `docs/rfcs/` has the folder of the RFC, else the default branch, read with
`git symbolic-ref --short refs/remotes/origin/HEAD` (without `origin/`), which
the ledger reads too when `base` is left out; with no `origin/HEAD`,
`gh repo view --json defaultBranchRef`; with no remote: ask the person. Never
assume `main`.

```bash
node .loopwright/loop/cli.mjs ledger tasks --rfc <RFC> --input <file>
```

A task with no `Paths:` line is registered with `paths: []`, and so runs alone.
A task that is already done (a blocker too) is registered, then recorded
with `node .loopwright/loop/cli.mjs ledger merged --rfc <RFC> --input <file>`
(`{ "task", "pr", "commit", "files" }`, found with
`gh pr list --state merged --search "#<N>" --json number,mergeCommit`; `commit` is
`mergeCommit.oid`, `files` as /babysit-pr rule 1), to free what it blocks. `/execute-issue <task>` with no
ledger registers that task alone, under its RFC; if a blocker of it is open,
stop and report; never leave an edge out to get past a refusal.

## 3. A wave

```bash
node .loopwright/loop/cli.mjs next --rfc <RFC>
```

The person is asked nothing: show them the wave, what starts and what waits and
for what. A task that waits starts only with the person's own words, recorded
with `node .loopwright/loop/cli.mjs ledger force --rfc <RFC> --input <file>`
(`{ "task", "over", "said" }`); never write them for them.

For each task that starts, make its worktree, in a folder that this session may
use (`/add-dir` when it is outside, or the coders come back `blocked`), and start its
lead with the task, RFC and base. Keep a native task (TaskCreate) per task and step
for the person's view; `status` is the record.

```bash
node .loopwright/tracker/cli.mjs start <N>
git fetch origin
git worktree add <folder outside the checkout> -b task/<N>-<slug> origin/<base>
npm ci --prefix .loopwright    # in the worktree, once
```

`start` comes first, so that a refusal leaves no worktree or branch: at exit 1
somebody else has the task, and at 1 or 3 it does not start; tell the person.

With no remote, branch from `<base>`. A lead stops and reports if `next` lists its
task under `Waits` or, for a task that starts, its worktree is not clean. Once a
task has merged into a feature branch with no PR out of it, open one as a draft
with the line that `trailer <RFC> --base <default branch>` prints, a draft until every task is merged.

## 4. A dispatch

Every agent is opened so, in the task's worktree. The brief is JSON (a
coder has `step` or `fix`, a reviewer `reviews`, `diff` and `scope`, an
investigator `symptom`):

```json
{ "role": "coder", "task": 61, "title": "...", "step": { "n": 1, "of": 3, "text": "..." },
  "paths": ["dir/**"], "readFirst": ["docs/specs/issue-<N>.md"],
  "criteria": [{ "id": "A1", "action": "...", "effect": "...", "check": "..." }],
  "outside": ["..."], "done": "..." }
```

```bash
node .loopwright/loop/cli.mjs ledger dispatch --rfc <RFC> --input <brief file>
```

- Exit 0: it prints `id`, `prompt`, `model` and `label`. Open the agent, below.
- A coder's cause goes in `investigation`, the id of an investigation of this task
  that came back `done` (the prompt carries what it found), or, when plain, in
  `cause`, never both. `finding` is defined in section 7 step 4.
- Work that is open or finished is refused until `--reason <why>`: give one only
  when its agent is gone, or a review or the person asks for it again.
- Before each dispatch, and on each tick of babysit, `node .loopwright/tracker/cli.mjs renew <RFC>` (the lease
  lasts 30 minutes). Exit 1: finish the running step, start nothing else, tell the
  person. Exit 3: go on, and say it once.

### Open the agent

Every agent of sections 6 to 8 and of `/babysit-pr` is opened here, as the line
of `worker check` says: `workers: subagent`, or the other.

- **Subagent**: open the generic agent of the role (`planner`, `coder`, `investigator` or
  `reviewer`) with that `model` and `label`, and tell it to read the prompt file and follow
  it: never paste the text. When it ends, put its last message, whole, in a file
  and record it, below.
- **Worker**: the coordinator plays every lead.
  - Open, in the task's worktree: `node .loopwright/loop/cli.mjs worker open <id> --rfc <RFC>` (`--workers <value>` too, when the person gave one).
    Exit 1: its `REFUSED` line says why, and the person is told at once. Only for no room (`no room for`) the dispatch waits: go on with what runs,
    and open it again after the next answer; with nothing running, stop.
  - Resuming: `node .loopwright/loop/cli.mjs worker status --rfc <RFC>` first, and do what each line says. A dispatch that is
    `opening` or `waiting` is opened again, and one that is live is waited for, never made again (`--reason` is refused while it is live); one that `returned` is closed.
  - Wait, in any worktree: `node .loopwright/loop/cli.mjs worker wait --rfc <RFC>`, with a timeout of 10 minutes for the call,
    again at its own timeout, until a line is more than `working`.
  - `answered`: record it with the command that its line ends with (it goes to the task's worktree), and then `node .loopwright/loop/cli.mjs worker close <id> --rfc <RFC>`.
  - `needs-person`: tell the person which window, never answer for them, and `wait` again with `--told <id>`.
  - `silent`: `node .loopwright/loop/cli.mjs worker ask <id> --rfc <RFC>` prints the message to send to its session.
  - `ended` or `lost`: `node .loopwright/loop/cli.mjs worker end <id> --rfc <RFC>`, then a new dispatch: its uncommitted work is in the patch that the prompt names, not in `git diff`.
  - `unknown`, after two waits that end with it: tell the person and stop waiting on that one; once they closed its window, add `--stopped "<said>"` to `worker end`.
  - `toldByPerson` in an answer is a ruling; one that changes a criterion goes on as section 2 says of a ruling.

Recording, in the task's worktree:

```bash
node .loopwright/loop/cli.mjs ledger return --rfc <RFC> --dispatch <id> --input <message file>
```

Exit 1: the `REFUSED` lines go back to the same agent, at most twice; then the task
stops and the person is told which dispatch and lines.

## 5. The four ways back

- `done`: go on.
- `needs-clarification`: answer what the RFC, the map or the code settles. Record
  it with `node .loopwright/loop/cli.mjs ledger ruling --rfc <RFC> --input <file>`
  (`{ "task", "dispatch", "question", "decision", "by", "costIfWrong" }`, `by`
  `coordinator`), then dispatch again with the answer in the brief. A product
  change goes to the person, recorded with `by` as `author`.
- `outside-scope`: the work goes to the task that owns it, never into this one in
  silence. Record a ruling on this task that says where, and comment on the
  owner (`node .loopwright/tracker/cli.mjs comment <owner-task> --body-file <file>`); with no owner, tell the person.
- `blocked`: `node .loopwright/tracker/cli.mjs block <N> --reason <why>`, with what it waits for; the task stops until what it
  waits for is on the ledger and a ruling says so, and `start <N>` when it goes on.

## 6. Plan

Dispatch the **planner**, and open it (section 4): it writes `docs/specs/issue-<N>.md` and returns `spec`
and `paths`. Send the plan back if steps contradict each other or the criteria,
mandate what the gate treats as a defect, or touch files that an earlier step creates.

```bash
node .loopwright/loop/cli.mjs paths --rfc <RFC> --task <N>
```

Exit 1: the task waits for what the line names: stop, and run `paths` again when
that one has merged. Exit 0: record the plan: `ledger approval` with `{ "dispatch", "by", "who", "where" }`, `by` `agent`;
commit the spec (`docs: add spec for #<N>`) and link
it with `node .loopwright/tracker/cli.mjs comment <N> --body-file <file>`.

## 7. Implement, step by step

For each step of the plan, in order:

1. Note `git rev-parse HEAD`, then dispatch and open (section 4) a fresh **coder** with the `step`. A
   fix of a finding in a step is the same `step` again, and its prompt already
   carries the findings of the last review; `fix` is for what belongs to no step.
2. Check it yourself: the step's verification command, then those of
   `node .loopwright/loop/cli.mjs commands`.
3. Dispatch the **reviewer** with `scope: step`, `reviews` the coder's id and
   `diff` the range (`git diff <noted commit>..HEAD`).
4. A failed check, or a blocker or major finding, is a round. Dispatch a coder with the same `step`,
   whose `text` has your failed check, and then a review of the fix. A round that
   fixes a finding names it in `finding`, in a `step` as in a `fix`: one line per finding:
   `<file>: <what breaks>` with no line number, or the test's name, or the gate's
   metric and file. When a finding comes back, copy its line from `status --rfc`.
   If the cause is unknown, an **investigator** goes first, and always before a second
   fix of the same finding; a failure that names its own cause (an error with its
   line) goes straight on. A repeated finding goes with its investigation; the others
   go in the same dispatch only when that cause is theirs too, else in another. Five at most; from the fourth the coder
   is fresh and more capable (`model` with `modelReason`). At the cap, rule on each
   open finding: park it, or, if it shows a defect in the plan, rule on the
   correction and carry it into the next step. A minor finding is ruled deferred.

## 8. Gate, paths, and the review of the branch

With a gate, run
`node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`
and fix with a `fix` coder as in section 7 until it is green. With none, `commands` says so.

```bash
git fetch origin
node .loopwright/loop/cli.mjs paths --rfc <RFC> --task <N> --diff
node .loopwright/loop/cli.mjs ready --rfc <RFC> --task <N>
```

- `paths --diff` exit 1: the branch collides with a task. It waits, updates onto
  the merged base (`git fetch origin`, then `git merge origin/<base>`), regenerates what
  the lines say to regenerate, and is reviewed again.
- `ready` names each area that the diff touches and has no review of this commit,
  `rest` too. The task's own spec (`docs/specs/issue-<N>.md`) is no area's file:
  nobody reviews it, and each reviewer reads it (`readFirst`). Dispatch and open (section 4) one
  **reviewer** per area at once, each with `scope: branch`, `area`,
  `diff` as `git diff <ref>...HEAD`, `<ref>` being the one that `paths --diff` says it changed against, `reviews` the ids of the task's coder
  dispatches that came back done, and the paths of that area in the diff.
  Together they answer every criterion: give each its part.
- Findings: ONE coder dispatch for the whole list, a `finding` for each as in
  section 7 step 4, the
  gate again, the reviews again. Five rounds at most, as in section 7: at the cap
  the PR stays a draft and the person gets the open findings. `ready` at exit 0
  ends this section.

## 9. The draft PR

The push runs the whole gate when `verdict.local` is true: commit everything
first, give it a timeout as long as the gate, never background it. A push refused
for having no verdict is fixed by removing its cause, never with `--no-verify`.

```bash
node .loopwright/loop/cli.mjs pr-body --rfc <RFC> --task <N>
node .loopwright/tracker/cli.mjs trailer <N> --base <base>
git push -u origin task/<N>-<slug>
gh pr create --draft --base <base> --title "<type>: <task title> (#<N>)" --body-file <body file>
node .loopwright/tracker/cli.mjs pr <N> --url <url> --state open
```

The body file holds what and why (from the spec), the plan, the line that `trailer`
prints (never written by hand) and the block that `pr-body` prints, markers included.
Nothing merges here.

## 10. Start babysitting

Invoke the `loop` skill with `/babysit-pr <pr-number>` and `--workers <value>` when the person gave one, with no interval, and
report the PR, the base, the gate and what waits and for what.
