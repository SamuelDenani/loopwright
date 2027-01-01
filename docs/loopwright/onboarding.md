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
a branch, `chore/onboarding`, and ends with one PR that you merge. The PR is a
draft only in a repo with no gate, where every PR stays one. It resumes from
wherever the last run stopped, so an interrupted run costs nothing.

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
- `loop audit` lists what went stale, one line each. It runs no test. It lists
  evidence that is gone, source that no area covers, a persona that is missing,
  a persona with a dead path or without the test command of the map, and a
  proposal that waits for you. Evidence that only moved to another line is a
  NOTE: it does not make the exit code 1. It writes nothing. With `--rfc <N>` it
  also checks the ledger of that RFC and the gaps in a persona that reviews
  named. `/babysit-pr` runs it once, when the last task of an RFC merges.

## The loop commands

Run them as `node .loopwright/loop/cli.mjs <command>`. Below, `loop <command>` is
that. With no command, or with `--help`, it lists them.

Exit codes are the gate's: `0` fine, `1` refused, `2` could not run. A call of
the wrong shape gets 2: a flag that is missing or unknown, or the wrong number of
arguments. A value that is wrong, such as `--timeout abc`, is a refusal. A
refusal prints one `REFUSED <rule>: <what>` line for each problem, all at once,
and writes nothing.

Words that the commands use:

- A **dispatch** is one call of an agent: the prompt that `loop brief` built, and
  what the agent sent back.
- The **coordinator** is the session that runs `/execute-issue` for an RFC. It
  registers the tasks, starts them, records, and writes no code.
- A **task lead** is the session that the coordinator starts for one task. It
  dispatches the coder and the reviewers of that task, and writes no code either.
- A **wave** is the tasks that may start together: their blockers are merged and
  their paths do not meet those of a task that is running. `loop next` lists it.
- The **worktree of a task** is a git worktree on the branch `task/<N>-<slug>`,
  where its lead works. The commit of that folder is the `head` that the ledger
  records. The folder has to be one that the session may use (`/add-dir` when it
  is outside), or the coders come back `blocked`.

### `loop survey`

Proposes the areas from what git tracks, with the unplaced files, shared files,
`CLAUDE.md` files and agents of the repo's own. Writes nothing.
Flag: `--json`.
Exit codes: 0. It refuses nothing. 2 for an unknown argument.

### `loop onboard`

Without a subcommand, lists these. A subcommand that reads JSON takes it from a
file, or from `-` for stdin. Each one saves at once, so a failed agent costs one
area.
Exit codes: 0, or 2 for a subcommand that does not exist.

#### `loop onboard status`

Which phase is next and what is missing in it. This is the guard of the other
skills. Flag: `--json`.
Exit codes: 0 only when onboarding is complete, 1 when it is not, 2 for an unknown
argument.

#### `loop onboard start`

Records the survey as done. Safe to run again: it keeps every answer.
Exit codes: 0, or 1 when `onboarding.yml` is gone and `map.yml` has areas. It
takes no flag.

#### `loop onboard answer`

`loop onboard answer <key> --input <file|->` records one answer of the interview.
The keys are `areas`, `product`, `never`, `offLimits`, `replacing`, `commands`,
`shortcuts` and `names`.
Exit codes: 0, 1 for an answer that is wrong (every problem at once) or when
onboarding was not started, 2 for a missing or unknown key, or no `--input`.

#### `loop onboard map`

`loop onboard map --input <file|->` records the report of one area. Every line of
evidence is checked against the files. With `--links <area>` it takes only the
relations of another area to a new one.
Exit codes: 0, 1 refused (an area that is not in the map, areas not confirmed
yet, evidence that no file shows, or JSON that is not), 2 with no `--input`, an
extra argument, or `--links` with no area.

#### `loop onboard check`

Runs the `needs` and `run` of each area's test once, each distinct command once.
Flags: `--timeout <seconds>` (default 600), and `--input <file|->` with
`{ "red": { "<area>": "why it is red today" } }` for a test that runs and fails.
Exit codes: 0, 1 refused (a test that fails with no reason given, an area in
`red` that does not exist, a `--timeout` that is not a whole number of seconds
from 1 to 86400, onboarding not started or the areas not mapped), 2 for an
unknown flag, a flag with no value, or an extra argument.

#### `loop onboard personas`

`loop onboard personas --input <file|->` records one persona, from
`{ "area", "role", "body" }`.
Exit codes: 0, 1 refused (a body that breaks the rules above, an area or a role
that does not exist, JSON that is not, onboarding not started), 2 with no
`--input` or an extra argument.

#### `loop onboard refresh`

`loop onboard refresh <area>` asks for one area again.
Exit codes: 0, 1 for an area that does not exist or onboarding not started, 2
unless there is exactly one argument.

#### `loop onboard add`

`loop onboard add <path>` adds an area. Flag: `--id <id>`.
Exit codes: 0, 1 for an overlap, a taken id, a path that no file matches or
onboarding not started, 2 unless there is exactly one path, or for `--id` with no
value.

### `loop commands`

Prints what this repo runs to check itself: the command of each configured
collector, or, with no gate, what the person gave in the interview. It takes no
flag.
Exit code: 0, always.

### `loop shortcuts`

Prints the seven forbidden acts and how this repo's language spells them. With a
gate, the spellings that the gate measures come first and, apart, the ones it
does not. A spelling that is not measured is just as forbidden. It takes no flag.
Exit code: 0, always.

### `loop brief`

Builds the prompt of a dispatch from a brief, which is JSON: the persona of the
area, then the repo's commands and spellings, then the brief. It refuses a brief
with a gap, a field that does not exist, a path that is off limits (a reviewer's
brief may name one, because a reviewer only reads), a finding or the `what` of a
cause with no letter or digit in it, or a repo that is not onboarded.
Flags: `--input <file|->`, and `--out <file>` to write the prompt to a file that
is not there yet, outside `.loopwright/`.
Exit codes: 0, 1 refused (also for an `--out` file that exists or is under
`.loopwright/`, and for JSON that is not), 2 with no `--input`, `--out` with no
file, or an extra argument.

### `loop answer`

Checks what an agent sent back: one JSON block whose `outcome` is `done`,
`needs-clarification`, `outside-scope` or `blocked`, each with its own fields.
`done` has to carry evidence. Prints the answer as JSON.
Flags: `--role <planner|coder|reviewer|investigator>` and `--input <file|->`.
Exit codes: 0, 1 refused (no JSON block, a role that is not one of the four, a
field that is wrong, a `done` with no evidence), 2 with no `--role` or no
`--input`.

### `loop ledger`

Records an event of an RFC in its ledger, which is only ever appended to. A check
and its write happen under a lock, so several task leads can write at once. The
command refuses what is not proven. Flags: `--rfc <N>` and `--input <file|->`.
`<N>` is the reference of the RFC and a task id the reference of the task, as the
tracker prints it in `ref`: a whole number, or `t-...` for an RFC and `s-...` for a
task. A whole number is the same with or without quotes; the file is `rfc-<N>.jsonl`
either way.
`dispatch` and `return` run in the worktree of the task.
Exit codes: 0, 1 refused, 2 for an event that does not exist, no `--rfc` or no
`--input`, or a flag that the event does not take. Below, what each event refuses.

#### `loop ledger tasks`

Registers the approved set: id, title, paths, `blockedBy` and criteria of each
task, and the `base` branch its PRs go into. A task may also carry `text`, its body
as `tracker text` prints it: the ledger keeps only its hash, which an approval
covers. The ledger never calls the tracker, so a text that somebody changed there
shows only when the skills register the set again from `tracker text`, which they
do at the start of each run, a resumed one too, and `/babysit-pr` before it dispatches anything.
Exit codes: 0, 1 for a set the ledger refuses (an empty list, a blocker that is
nowhere, a circle of blockers, a task that is done being changed).

#### `loop ledger approval`

Records who approved the text of a task, or who accepted a plan. A task takes
`{ "task", "by", "who", "where" }` and a plan `{ "dispatch", "by", "who", "where" }`,
exactly one of `task` and `dispatch`, where the dispatch is a planner that came
back `done`. `by` is `person` or `agent` and has no default; `who` is their GitHub login,
not their name, since the PR body may be public;
`where` says how it came about, in the words of whoever gave it ("answered in the
/grill-rfc session, 2026-12-31"). A person who types `/execute-issue` approves the
open tasks it names, with the text they have then, and is asked nothing: `where` is
the command. A command that an agent started approves nothing by itself. An agent that approves because the person told
it to is `by: agent`, with that instruction in `where`. The command cannot check
who approved: `loop pr-body` shows it as it was reported. The ledger works out
the hash of the title, paths, criteria and text of the task, and a body that
brings one is refused. Only the last approval of a task counts.
A dispatch, for any role, is refused for a task with no approval, or whose title,
paths, criteria or text changed after it (not its `blockedBy` or labels), and
the line says how a person approves it. A ledger from before this
event reads as before: its tasks wait for an approval.
Exit codes: 0, 1 for a body with a gap (all of them at once), a task that is not
registered or has ended, or a dispatch that is not a planner that came back done.

#### `loop ledger dispatch`

Takes a brief and prints the id, the prompt file, the model and a label for the
agent. Flags: `--reason <why>` to dispatch work that is open or done, and `--json`.
It refuses a second fix of one finding that names no new cause. The prompt of a
branch review ends with what the coders and the step reviews of the task did not
check: the reviewer checks each one, or repeats it in its own `notChecked`.
A `--reason` says that the agent is gone, so it is refused while the worker of the
dispatch it replaces is live (`opening`, `opened` or `asked`): wait for it, or end it
with `loop worker end`.
Exit codes: 0, 1 for a task that is not registered, has ended or has no approval of its
current text, a dispatch that
twins one that has not come back, or work that is open or done with no
`--reason`, or with a `--reason` while its twin has a live worker. 2 for `--reason`
or `--json` on another event.

#### `loop ledger return`

Records the last message of an agent for `--dispatch <id>`. It refuses an answer
that is not one of the four, or that lacks what its outcome needs. An answer may
carry `toldByPerson`, what a person told the worker outside its brief: the command
prints it in a NOTE, to be recorded as a ruling. If it changes a criterion, the
text of the task changes, and the ruling is what approves it. When the dispatch has a worker that
is still live, the output ends with a NOTE and the line that closes it:
`cd <folder> && node .loopwright/loop/cli.mjs worker close <dispatch> --rfc <N>`.
Exit codes: 0, 1 for a dispatch that does not exist, was replaced, ended without an
answer or already came back, or an answer that is refused. 2 with no `--dispatch`.

#### `loop ledger ruling`

Records a decision, with `question`, `decision`, `by` (`author` or
`coordinator`) and `costIfWrong`. A ruling by the author may `settle` criteria,
merged files, or the persona gaps of an area.
Exit codes: 0, 1 for a `by` that is not one of the two, a dispatch that does not
exist, or a `settles` that the one who rules may not settle.

#### `loop ledger force`

Records the person's own words, in `said`, to start a task over another that it
would wait for. It has no `by`: nothing says who wrote the words.
Exit codes: 0, 1 for a task forced over itself, or one that is not registered.

#### `loop ledger merged`

Records a merge: task, PR, commit, and the files of the PR.
Exit codes: 0, 1 for a task that is not registered or has ended.

#### `loop ledger closed`

Records a task that ended with no merge, with the reason.
Exit codes: 0, 1 for a task that is not registered or has ended already.

### `loop status`

Who is on what in each task of an RFC, how many dispatches and fix rounds it has
had, what is blocked, what waits on the person (a task with no approval of its current text has a line of its own), and the rulings. An open dispatch that `loop worker open` touched says so under its prompt: `opened as session <id>`, `waits for room: <why>`, `could not start as a session: <why>`, or `starting as a session, not confirmed yet`; in `--json` it is the `worker` field of that dispatch, which is absent for the others. With no `--rfc`, one line for each ledger of the repo.
Flags: `--rfc <N>`, `--json`.
Exit codes: 0, also when there is no ledger. 2 for a `--rfc` that is not a
number, or an extra argument. A dispatch that ended without an answer shows as
`d14 ended without an answer`, and a worker that was asked once says so.

### `loop next`

What may start now: blockers merged, paths apart from every running task of this
repo, and room under `loop.maxParallel` in `.loopwright/config.json` (3 when
absent). A shared file never makes a task wait. A task that waits starts only with
a `ledger force`. Flags: `--rfc <N>` (required), `--json`.
Exit codes: 0, also when there is no ledger. 1 for a bad `loop` block in the
config. 2 with no `--rfc`, or an argument that does not exist.

### `loop paths`

The declared paths of a task against what runs. With `--diff`, run in the worktree
of the task, the files that its branch really changed, against `origin/<base>`
when that exists and against `<base>` when it does not. It says which. Flags: `--rfc <N>`,
`--task <id>`, `--diff`, `--json`.
Exit codes: 0, 1 when the task collides with another, when the RFC has no
ledger, or when the task is not registered. 2 with no `--rfc` or no `--task`, or
an argument that does not exist.

### `loop ready`

Run in the worktree of the task. Whether every area that the diff touches, `rest`
too, has an approved review of this commit, every criterion is answered as met, no
dispatch is open, no question waits for a ruling and the tree is clean. It says
nothing of the gate.
Flags: `--rfc <N>`, `--task <id>`.
Exit codes: 0, 1 with a line for each reason (also for a task that is not
registered), 2 with no `--rfc` or no `--task`.

### `loop pr-body`

The approval of the task and the acceptance of its plan as they were recorded (an agent's is
written as an agent's, never as a person's, and who and where are cut and quoted), the criteria with what was run and seen, the rulings and what was not checked, as
Markdown between `<!-- loop pr-body -->` markers, for the body of a task PR. Run
it in the worktree of the task. When `loop ready` would say yes, it lists only
what the branch reviews left, because they were told what the coders and the step
reviews left. Otherwise it lists what everyone left, and if git could not say what
the diff touches it adds a note, in a comment, that sends you to `loop ready`. The
last line counts the dispatches and the fix rounds.
Flags: `--rfc <N>`, `--task <id>`.
Exit codes: 0, even for a task that is not registered, where it says so. 2 with
no `--rfc` or no `--task`.

### `loop audit`

What is stale in the map and the personas. With `--rfc <N>`, also the state of
that ledger. Writes nothing. Flag: `--rfc <N>`.
Exit codes: 0 when nothing is wrong, with or without NOTE lines. 1 when something
is stale. 2 when there is no `map.yml`, no ledger for the RFC, or an argument that
does not exist.

### `loop worker`

Who opens the specialists: subagents, which is the default, or sessions of
Agentistics. `check` says which one is set, and why, and whether this machine can
do it. It opens nothing. Flag: `--workers <subagent|agentistics>`, which beats
the setting.
`open <dispatch> --rfc <N>` opens one dispatch of the ledger as one session of
Agentistics, once. Run it in the linked worktree of the task, on its branch, with
`npm ci --prefix .loopwright` done there. It checks the setting, the dispatch and
the approval of its task, then writes `.loopwright/run/<dispatch>/` and
`.claude/settings.local.json` (the agent, the denials and the guard), both kept
out of git, and starts the session. Both paths go in the repo's
`info/exclude`, and the two lines stay there after a refusal or a close. One call
at a time takes or gives these files, per ledger. It refuses a worktree that has a
worker already, except for reviewers, a settings file or run folder that git
tracks, does not ignore, or that you made, and a link in place of `.claude`,
`.loopwright`, `.loopwright/run` or the settings file. Asked again it says the same session, or finds the one that a killed call
started. With no room (memory, or the cap on top models) the dispatch waits and a
later call opens it. Flag: `--workers`.
`return <dispatch> --input <file|->` is what a worker runs, in its worktree, to
hand its answer in. It checks it as `ledger return` does, refuses a bad one or a
second one, and keeps the message whole in `.loopwright/run/<dispatch>/answer.md`,
which `loop ledger return --input` takes as it is. It reads the ledger and never
writes to it, and it refuses a dispatch that ended without an answer, was replaced
or came back.
`status --rfc <N> [--json]` crosses that file with what Agentistics lists, for each
worker that is open, and says what to do next as a command to run:
`answered` (a valid answer, whatever the session does), `working`, `needs-person`
(tell the person which window; never answer for them), `silent` (the turn is over
with no answer), `ended` (exited, closed, or gone from a list that was read), `lost`
and `unknown`. A list that cannot be read is `unknown`, and is never `ended`. Each
line says what to do in words first and then gives the command last, as
`cd <folder> && node .loopwright/loop/cli.mjs ...`, so that it works when copied
whole, from any folder. The `answered` command is `ledger return --dispatch <d>
--input <absolute answer.md> --rfc <N>`, and it goes into the worktree of the worker,
where `ledger return` has to run; the others go into the folder you ran `status` in.
`status` lists, besides, three workers that Agentistics may not list: `opening`
(the start was not confirmed, for example because the leader was lost: the line is
`worker open <d> --rfc <N>` again, in the worktree of the worker, which looks for its
session first, and never a new dispatch), `waiting` (no room: the same line, later)
and `returned` (the dispatch came back and its worker was not closed, for example
because Agentistics was off: the line is `worker close`). `wait` prints them and never
waits for them: when they are all that is left it comes back at once.
A session id, or a reason read from the ledger, is shown as one line, cut.
`wait --rfc <N> [--timeout <seconds>] [--told <dispatch>]` looks at the answer files
every 2 seconds and at the list every 15, and comes back as soon as one worker is
anything but working or unknown; at the timeout (540 seconds by default) it prints
the states and exits 0. `--told` (repeatable) names a dispatch whose worker is in
`needs-person` and whose person was told: that worker does not make `wait` come back
until it is in another state.
`ask <dispatch> --rfc <N>` is for a silent worker: it records that it asked once, and
prints the session and the one message to send it with your own message tool, since
agentop has none. A second ask is refused: silent twice is ended.
`end <dispatch> --rfc <N> [--stopped <said>]` is for a worker that is `ended`, `lost`
or silent after it was asked. In this order: it checks everything that can refuse,
and only then kills. It refuses a HEAD that is not on a branch of the task, a merge
or rebase half done, a conflict, a repository inside the worktree, a patch that
git would not ignore, and another live worker of a dispatch that is still open in
the same worktree (wait for it): a refusal leaves everything as it was, and kills
nothing. For `lost` and silent workers it then runs `agentop session kill`, and
changes nothing if agentop does not confirm. It looks again for an answer, and if
one arrived it refuses and gives the `answered` step. In the worktree that the worker
was opened in (so the leader may stand anywhere) it saves what was not committed as
`.loopwright/run/<dispatch>/left.patch` (`left.2.patch` and on when one is there,
never replacing it), proves that the patch applies on the last commit, puts the
worktree back on that commit and takes the settings file out when it is ours. It
records `ended` only if the ledger still has the dispatch open, and says so when it
does not. When nothing is left uncommitted but an earlier call saved a patch, the
newest one is named. A worktree that is gone is recorded as `ended` with nothing
saved, and says so; the next prompt says that what it had not committed is lost.
`--stopped "<what the person said>"` is for a worker that is `unknown` because
Agentistics cannot be read: it takes the person's word that the session stopped. It
does not read the list and does not kill, and the words go in the `why` of the
event as one line, cut. An answer file still refuses it. Two calls at once end the
worker once. An ended dispatch is not open: an answer to it is refused, the next
dispatch of the same work needs no `--reason`, and its prompt says what the first
left (its commits and its patch). A third dispatch after two that ended on the same
work is refused until a ruling by the author names the last one.
The events of `loop worker` have the states `opening`, `opened`, `waiting`, `failed`,
`asked`, `ended` and `closed`; the ledger keeps the last one of each dispatch.
`close <dispatch> --rfc <N>` is for after `ledger return`, never before. It takes the
settings file out (when it is ours and no other open worker is in that worktree),
asks agentop to retire the session with `agentop session retire`, and records
`closed`. agentop only files the request and the session ends later, so a row that is
still listed after a good `close` is normal. A session whose row is `exited` or
`closed`, or is gone from a list that was read, counts as retired and is not asked
again. When agentop does not accept the request it exits 1, the settings file is gone
all the same, and the same command is run again. The run folder stays.
[workers.md](workers.md) says how to turn it on and what a person sees.
`guard` is the hook of a worker: it reads one call of a tool as JSON on stdin and
refuses what a worker may not do (starting agents or sessions, writing to the
board or the ledger). Of `loop worker` it lets `return`, `status` and `check` pass;
`open`, `wait`, `ask`, `end` and `close` are the leader's. It never says `allow`, and it
stops drift, not intent.
Exit codes: 0, and for `guard` also a refusal, which is a JSON on stdout. 1 when
Agentistics is chosen and cannot be used here, with the reason, or when `open`
refuses, waits for room, or cannot tell whether the session started, or when
`return`, `ask`, `end` or `close` refuses (a refusal changes nothing), or when
`close` cannot ask agentop. 2 for no subcommand, a wrong flag or argument, or a
config that cannot be read.

## Limits

What the loop cannot know. Read this before you trust a line of the ledger.

- **Who said it.** A ruling with `by: author`, and every force, is written by an
  agent. The ledger cannot prove that the person said it. Read the rulings in the
  PR.
- **Findings are recognised by their text.** The same finding in other words is a
  new one, and the rule that a second fix needs a new cause does not see it.
- **`loop paths --diff` reads the declared paths of running tasks.** It reads the
  real diff of the task you run it for, and of merged tasks, but not what a
  running task has changed so far.
- **A fix asks for every review again.** A review is of one commit. A fix after
  it makes the review stale, so `loop ready` asks again for each area that the
  diff touches, not only the one that the fix was in.
- **Two coordinators on one dispatch.** If both replace the same dispatch at
  once, each orphans the other's agent. The one that lost is told only when it
  calls `return`.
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
  - In a shallow clone, a merge commit where the clone starts cannot be read. The
    audit says so, and `git fetch --unshallow` fixes it.
  - A persona gap ends when any persona file of the area has a later commit. The
    audit does not know whether the gap was about the builder or the reviewer, and
    a rebase that puts an old commit back gives it a new date. A shallow clone
    cannot tell, and the audit says so.

## Upgrading from v0.6.0

Nothing stops working, but the two skills that you have still ask you to approve each
task on a machine where `/grill-rfc` did not run. Commit what you changed in them,
then let the installer put the new ones in:

```bash
rm -r .claude/skills/execute-issue .claude/skills/babysit-pr
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | bash
```

## Upgrading from v0.5.0

`install.sh` never overwrites an agent, a skill or a doc, so after it runs again
the old ones stay, next to the new `.loopwright/loop/`. That does not work here:
the loop now refuses to dispatch a task before a person's approval of it is
recorded, and the skills of v0.5.0 do not know how to record one. These steps
remove what shipped with v0.5.0 and changed since. An install that has
`docs/loopwright/onboarding.md` came from v0.5.0; one that does not is older, and
its steps are in the next section. If you ran the installer over v0.4.0 and never
removed its files, take the steps of the next section, and remove
`docs/loopwright/onboarding.md` with them.

**First, commit what you changed.** The steps delete files, and git history is
then the only copy of what you wrote in them. Read a rule that you wrote in an agent
before you let it go.

```bash
git status --short   # nothing here? then there is nothing to commit
git switch -c chore/upgrade-loopwright
rm -r .claude/skills/grill-rfc .claude/skills/execute-issue .claude/skills/babysit-pr
rm .claude/agents/planner.md .claude/agents/reviewer.md docs/loopwright/loop-harness.md \
  docs/loopwright/onboarding.md docs/loopwright/principles.md
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | bash
git add -A && git diff --cached
```

The installer puts the new files back, adds `tracker.md` and `workers.md`, and
syncs `.loopwright/loop/` and `.loopwright/tracker/`. Your `config.json`,
`baseline.json`, map and personas are not touched, and `/onboard` does not have to
run again. Merge that branch before you go on.

An RFC that is under way keeps its ledger. The next `/execute-issue` that you type
on it approves its open tasks with the text they have then, and goes on.

## Upgrading from v0.4.0

`install.sh` never overwrites an agent, a skill or a doc, so after it runs again
the old ones stay, next to the new `.loopwright/loop/`. These steps remove the
agents, skills and docs that shipped with v0.4.0 and changed since. Coming from an
older one, see "Turning it on in a repo that already has loopwright" in
`docs/loopwright/quality-gate.md`.

**First, commit what you changed.** The steps delete files, and git history is
then the only copy of what you wrote in them. A rule of your repo that sits in an
agent now belongs in the interview, as a `never` or in a persona, so read what
you wrote before you let it go.

```bash
git status --short   # nothing here? then there is nothing to commit
git switch -c chore/upgrade-loopwright
rm -r .claude/skills/grill-rfc .claude/skills/execute-issue .claude/skills/babysit-pr
rm .claude/agents/coder.md .claude/agents/planner.md .claude/agents/reviewer.md \
  .claude/agents/set-reviewer.md .claude/agents/sub-issue-reviewer.md \
  docs/loopwright/loop-harness.md docs/loopwright/principles.md docs/loopwright/quality-gate.md \
  .github/ISSUE_TEMPLATE/task.yml
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | bash
git diff
```

The installer puts the new files back, adds `onboard`, `area-mapper`,
`persona-writer`, `investigator`, this page, `tracker.md` and `workers.md`, syncs `.loopwright/loop/` and
rewrites its section of `CLAUDE.md`. Your `config.json` and `baseline.json` are
not touched. The task form comes back with the fields Paths and Areas, which the
loop reads. If you had edited the form, put yours back from git, then add those
two fields. The
pre-commit hook is not in the list: it changed in its message and a comment, and
refuses what it refused, so the old one stays. So do `setup.sh` and the
`quality-gate.yml` workflow, which changed only for a repo with no gate and for
loopwright's own CI.

Whoever skips the removal keeps the old agents and skills. They have no guard:
they run with no personas, no areas and no ledger, as before, next to the new
`.loopwright/loop/`.

**Next, run `/onboard`.** Nothing else of the loop works before it.

The old skills kept a ledger of their own at
`~/.claude/loop-ledgers/<owner>/<repo>/issue-<N>.md`. The new loop does not read
it, and nothing migrates it. Finish or close what it lists under the old skills,
then delete that folder. A task that was under way is registered again by
`/execute-issue <N>` on the new ledger.
