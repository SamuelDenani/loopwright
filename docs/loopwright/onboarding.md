# Onboarding

Read this if you have never seen the loop. It says what onboarding gives a
repo, how to run it, what it leaves behind, and what every `loop` command does.
How work flows once a repo is onboarded is in `docs/loopwright/loop-harness.md`.

## What onboarding gives a repo

The agents that loopwright ships hold method: how to plan, build in small
steps with the test first, and review. They know nothing of your repo. What is
true of your repo is written in your repo, by onboarding, and a person approves
it by merging the PR. No agent touches code before that (P14 in
`docs/loopwright/principles.md`).

Onboarding divides the repo into **areas**: a folder, a package, or
`rest` for what no area covers. For each area it writes two **personas**, a
builder and a reviewer. A persona is a short file, in the voice of one named
person, that says what the area does, which rules hold in it, what it depends on
and how its tests run, each with the file and line that shows it. Every task that
the loop dispatches opens with the persona of its area, then the facts of the
repo, then the brief. A reviewer gets the reviewer persona, so the one who
judges is not the one who built.

`/grill-rfc` and `/execute-issue` refuse to start until onboarding is complete.

## Running it

Install the layer (`README.md`), then run `/onboard` in Claude Code. It works on
a branch, `chore/onboarding`, and ends with one draft PR that you merge. It
resumes from wherever the last run stopped, so an interrupted run costs nothing.

1. **Survey.** `loop survey` proposes areas from what git tracks: workspaces and
   nested manifests first, then the folders under each source root that hold five
   source files or more. A repo with fewer than 40 source files is one area.
2. **Interview.** One question at a time, each with an answer proposed from the
   repo, so that accepting is one word:
   - the areas, and whether the unplaced files go to `rest`;
   - what the product is, in one sentence;
   - what must never happen, repo-wide. Only you can say this: a rule with no
     line of code behind it cannot come from an agent;
   - paths that agents may read and must not write (generated or vendored);
   - paths on their way out;
   - with no gate, the commands to check the repo and the spellings of the seven
     forbidden acts in its language;
   - names. A blank is filled from a built-in list, and nobody is renamed.
3. **Map.** One `area-mapper` per area, read-only. It answers with a JSON report
   and the CLI writes it, after checking each `path:line` of evidence against the
   files.
4. **Check.** `loop onboard check` runs each area's test command once. A command
   that cannot run goes back to the mapper. A test that runs and fails goes to
   you, and the reason you give is written in the map.
5. **Personas.** One `persona-writer` per persona. The CLI refuses a path that is
   not in the repo, a file longer than 80 lines, and a first line that does not
   start with `You are <name>`.
6. **PR.** Areas, who is who, each rule with its evidence, what is red today, and
   what nobody checked. Read the personas before you merge: from then on they
   direct the agents.

## What it writes

| File | What | Committed |
|---|---|---|
| `.loopwright/map.yml` | Product, `never`, `offLimits`, shared files, areas with their paths, names, rules, relations and test | yes |
| `.loopwright/onboarding.yml` | Which phase is done, your answers, and a hash of each persona as the CLI wrote it | yes |
| `.loopwright/personas/<area>/builder.md` and `reviewer.md` | The personas | yes |
| `CLAUDE.md`, between `<!-- loopwright:areas:start -->` and `<!-- loopwright:areas:end -->` | The list of areas, for a session that works by hand | yes |
| `~/.loopwright/ledgers/<owner>/<repo>/rfc-<N>.jsonl` | What the loop dispatched and decided for an RFC | no, on your machine |

`map.yml` is the truth once it exists, and each command changes only its own
part. A persona that you edited is never overwritten: the new text is written
beside it as `<role>.proposed.md`, and you pick one. Onboarding never writes
`.loopwright/config.json`, the baseline, or a threshold.

## Refresh, add and audit

A repo moves on. Three commands keep the map true, and none of them starts over.

- `/onboard refresh <area>` asks for one area again: its report, its check and
  its two personas. The old report stays until the new one comes.
- `/onboard add <path>` makes a new area. `rest` is asked for again, because
  files may leave it, and each other area is scanned for references to the new one.
- `loop audit` lists what went stale, one line each: evidence that moved, a
  persona that names a file that is gone, a test command that no longer runs.
  It writes nothing and exits 1 when something is wrong. With `--rfc <N>` it also
  checks the ledger of that RFC and the gaps in a persona that reviews named.
  `/babysit-pr` runs it once, when the last task of an RFC merges.

## The loop commands

Run them as `node .loopwright/loop/cli.mjs <command>`. Below, `loop <command>` is
that. With no command, or with `--help`, it lists them. `loop/` may import from
`.loopwright/scripts/`, never the other way round: the gate knows nothing of
agents.

Exit codes are the gate's: `0` fine, `1` refused, `2` could not run (a wrong
argument counts). A refusal prints one `REFUSED <rule>: <what>` line for each
problem, all at once, and writes nothing.

### `loop survey`

Proposes the areas from what git tracks, with the unplaced files, shared files,
`CLAUDE.md` files and agents of the repo's own. Writes nothing.
Flag: `--json`.
Exit codes: 0, or 2 for an unknown argument.

### `loop onboard`

Without a subcommand, lists these. Every subcommand that takes `--input` takes a
file or `-` for stdin, with JSON. Each one saves at once, so a failed agent costs
one area.

#### `loop onboard status`

Which phase is next and what is missing in it. This is the guard of the other
skills. Flag: `--json`.
Exit code: 0 only when onboarding is complete, 1 when it is not, 2 for an unknown
argument.

#### `loop onboard start`

Records the survey as done. Safe to run again: it keeps every answer.
Exit codes: 0, or 1 when `onboarding.yml` is gone and `map.yml` has areas.

#### `loop onboard answer`

`loop onboard answer <key> --input <file|->` records one answer of the interview.
The keys are `areas`, `product`, `never`, `offLimits`, `replacing`, `commands`,
`shortcuts` and `names`.
Exit codes: 0, 1 for an answer that is wrong (every problem at once), 2 for a
missing or unknown key.

#### `loop onboard map`

`loop onboard map --input <file|->` records the report of one area. Every line of
evidence is checked against the files. With `--links <area>` it takes only the
relations of another area to a new one.
Exit codes: 0, 1 refused, 2 for wrong arguments.

#### `loop onboard check`

Runs the `needs` and `run` of each area's test once, each distinct command once.
Flags: `--timeout <seconds>` (default 600), and `--input <file|->` with
`{ "red": { "<area>": "why it is red today" } }` for a test that runs and fails.
Exit codes: 0, 1 when a test fails with no reason given, 2 for wrong arguments.

#### `loop onboard personas`

`loop onboard personas --input <file|->` records one persona, from
`{ "area", "role", "body" }`.
Exit codes: 0, 1 refused, 2 for wrong arguments.

#### `loop onboard refresh`

`loop onboard refresh <area>` asks for one area again.
Exit codes: 0, 1 for an area that does not exist, 2 for wrong arguments.

#### `loop onboard add`

`loop onboard add <path>` adds an area. Flag: `--id <id>`.
Exit codes: 0, 1 for an overlap, a taken id or a path that no file matches, 2 for
wrong arguments.

### `loop commands`

Prints what this repo runs to check itself: the command of each configured
collector, or, with no gate, what the person gave in the interview.
Exit code: 0.

### `loop shortcuts`

Prints the seven forbidden acts and how this repo's language spells them. With a
gate, the spellings that the gate measures come first and, apart, the ones it
does not. A spelling that is not measured is just as forbidden.
Exit code: 0.

### `loop brief`

Builds the prompt of a dispatch from a brief, which is JSON: the persona of the
area, then the repo's commands and spellings, then the brief. It refuses a brief
with a gap, a path that is off limits, or a repo that is not onboarded.
Flags: `--input <file|->`, and `--out <file>` to write the prompt to a file that
is not there yet, outside `.loopwright/`.
Exit codes: 0, 1 refused, 2 for wrong arguments.

### `loop answer`

Checks what an agent sent back: one JSON block whose `outcome` is `done`,
`needs-clarification`, `outside-scope` or `blocked`, each with its own fields.
`done` has to carry evidence. Prints the answer as JSON.
Flags: `--role <planner|coder|reviewer|investigator>` and `--input <file|->`.
Exit codes: 0, 1 refused, 2 for wrong arguments.

### `loop ledger`

Records an event of an RFC in its ledger, which is only ever appended to. A check
and its write happen under a lock, so several task leads can write at once. The
command refuses what is not proven. Flags: `--rfc <N>` and `--input <file|->`.
`dispatch` and `return` run in the worktree of the task.
Exit codes: 0, 1 refused, 2 for wrong arguments.

#### `loop ledger tasks`

Registers the approved set: id, title, paths, `blockedBy` and criteria of each
task, and the `base` branch its PRs go into.

#### `loop ledger dispatch`

Takes a brief and prints the id, the prompt file, the model and a label for the
agent. Flags: `--reason <why>` to dispatch work that is open or done, and `--json`.
It refuses a second fix of one finding that names no new cause.

#### `loop ledger return`

Records the last message of an agent for `--dispatch <id>`. It refuses an answer
that is not one of the four, or that lacks what its outcome needs.

#### `loop ledger ruling`

Records a decision, with `question`, `decision`, `by` (`author` or
`coordinator`) and `costIfWrong`. A ruling by the author may `settle` criteria,
merged files, or the persona gaps of an area.

#### `loop ledger force`

Records the person's own words, in `said`, to start a task over another that it
would wait for.

#### `loop ledger merged`

Records a merge: task, PR, commit, and the files of the PR.

#### `loop ledger closed`

Records a task that ended with no merge, with the reason.

### `loop status`

Who is on what in each task of an RFC, what is blocked, what waits on the person,
and the rulings. With no `--rfc`, one line for each ledger of the repo.
Flags: `--rfc <N>`, `--json`.
Exit codes: 0, or 2 for wrong arguments.

### `loop next`

What may start now: blockers merged, paths apart from every running task of this
repo, and room under `loop.maxParallel` in `.loopwright/config.json` (3 when
absent). A shared file never makes a task wait. A task that waits starts only with
a `ledger force`. Flags: `--rfc <N>` (required), `--json`.
Exit codes: 0, 1 for a bad `loop` block in the config, 2 for wrong arguments.

### `loop paths`

The declared paths of a task against what runs. With `--diff`, run in the worktree
of the task, the files that its branch really changed. Flags: `--rfc <N>`,
`--task <id>`, `--diff`, `--json`.
Exit codes: 0, 1 when the task collides with another, 2 for wrong arguments.

### `loop ready`

Run in the worktree of the task. Whether every area that the diff touches, `rest`
too, has an approved review of this commit, every criterion is answered as met, no
dispatch is open and the tree is clean. It says nothing of the gate.
Flags: `--rfc <N>`, `--task <id>`.
Exit codes: 0, 1 with a line for each reason, 2 for wrong arguments.

### `loop pr-body`

The criteria with what was run and seen, the rulings and what was not checked, as
Markdown between `<!-- loop pr-body -->` markers, for the body of a task PR.
Flags: `--rfc <N>`, `--task <id>`.
Exit codes: 0 (it refuses nothing), 2 for wrong arguments.

### `loop audit`

What is stale in the map and the personas. With `--rfc <N>`, also the state of
that ledger. Writes nothing. Flag: `--rfc <N>`.
Exit codes: 0 when nothing is wrong, 1 when something is, 2 when there is no
`map.yml`, or no ledger for the RFC.

## Limits

What the loop cannot know. Read this before you trust a line of the ledger.

- **Who said it.** A ruling or a force with `by: author` is written by an agent.
  The ledger cannot prove that the person said it. Read the rulings in the PR.
- **Findings are recognised by their text.** The same finding in other words is a
  new one, and the rule that a second fix needs a new cause does not see it.
- **`loop paths --diff` reads the declared paths of running tasks.** It reads the
  real diff of the task you run it for, and of merged tasks, but not what a
  running task has changed so far.
- **A fix asks for every review again.** A commit after a review makes it stale,
  so a fix in one area asks for the review of every area that the diff touches.
  Two coordinators that replace the same dispatch at once orphan each other's
  agent. The one that lost is told only when it calls `return`.
- **The ledger is on one machine.** It lives in the home folder. Another machine
  starts with none, and `loop next` there does not see what runs here.
- **Personas, areas and tests:**
  - a persona cannot cite a build output, a file that git ignores;
  - a `CLAUDE.md` that is a link to a file outside the repo stops onboarding;
  - loose files of the root package go to `rest`;
  - a C# `test/Project.Tests` folder is not mirrored to the area `Project`;
  - test files flat in one folder cannot be given to an area without listing them.
- **The audit has limits too.**
  - For a PR merged by rebase that was recorded with no `files`, it reads one
    commit, the tip. GitHub lists at most 3000 files of a PR, so a larger one is
    recorded short.
  - A persona gap ends when any persona file of the area has a later commit. The
    audit does not know whether the gap was about the builder or the reviewer, and
    a rebase that puts an old commit back gives it a new date. A shallow clone
    cannot tell, and the audit says so.

## Upgrading from v0.4.0

`install.sh` never overwrites an agent, a skill or a doc, so after it runs again
the old ones stay, next to the new `.loopwright/loop/`. Start from a clean
branch and remove the files that changed since v0.4.0. Keep aside anything that
you wrote in them: a rule of your repo that sits in an agent now belongs in the
interview, as a `never` or in a persona.

```bash
git switch -c chore/upgrade-loopwright
rm -r .claude/skills/grill-rfc .claude/skills/execute-issue .claude/skills/babysit-pr
rm .claude/agents/coder.md .claude/agents/planner.md .claude/agents/reviewer.md \
  .claude/agents/set-reviewer.md .claude/agents/sub-issue-reviewer.md \
  docs/loopwright/loop-harness.md docs/loopwright/principles.md docs/loopwright/quality-gate.md
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | bash
git diff
```

The installer puts the new files back, adds `onboard`, `area-mapper`,
`persona-writer`, `investigator` and this page, syncs `.loopwright/loop/` and
rewrites its section of `CLAUDE.md`. Your `config.json` and `baseline.json` are
not touched.

Whoever skips the removal keeps the old skills, which have no guard: they run
without personas, areas or the ledger. Where new skills meet an engine with no
`.loopwright/loop/`, `node` exits 1, and a skill reads exit 1 as "not onboarded".
Run the installer again to bring the folder.

**Next, run `/onboard`.** Nothing else of the loop works before it.

The old skills kept a ledger of their own at
`~/.claude/loop-ledgers/<owner>/<repo>/issue-<N>.md`. The new loop does not read
it, and nothing migrates it. Finish or close what it lists under the old skills,
then delete that folder. A task that was under way is registered again by
`/execute-issue <N>` on the new ledger.
