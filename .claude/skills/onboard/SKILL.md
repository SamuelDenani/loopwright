---
name: onboard
description: Onboard this repo once so that the loop's agents know where they are. Surveys the repo, interviews the person, maps each area, runs each area's test once, writes a builder and a reviewer persona per area, and opens one PR that the person merges. Resumes from wherever the last run stopped. Also refreshes one area or adds one. Usage - /onboard [refresh <area> | add <path>].
---

# Onboard this repo

You are the coordinator. The CLI writes every file; agents and the person give
it JSON. The skill never edits `map.yml`, `onboarding.yml` or a persona by
hand, and it never writes to `.loopwright/config.json`, the baseline, a
threshold or the verdict. If the repo contradicts the config, tell the person
and change nothing. Exit codes: 0 fine, 1 refused, 2 could not run.

## 1. Branch

The state lives on `chore/onboarding`: be on it before you read the state.

`<owner>/<repo>` in every `gh` call of this skill is the value of the second line
that `which` prints (`repository: <owner>/<repo>`). Ask it first:

```bash
node .loopwright/tracker/cli.mjs which
gh repo view <owner>/<repo> --json defaultBranchRef --jq .defaultBranchRef.name
git symbolic-ref --short refs/remotes/origin/HEAD
git status --porcelain
git fetch origin chore/onboarding
```

- **Default branch:** the first command, then the second (without `origin/`),
  then, with no remote, the one local branch if there is only one; else ask the
  person. Never assume `main`. With no remote, skip the fetch.
- **The branch:** here, `git switch chore/onboarding`. Only on `origin`,
  `git switch --track -c chore/onboarding origin/chore/onboarding`. Nowhere,
  `git switch -c chore/onboarding <default branch>`.
- **The layer is not committed** (`git ls-files .loopwright` prints nothing, as
  after the installer): show the `git status --short` list, ask once, and with a
  yes commit all of it, the installer's change to `CLAUDE.md` too, as the first
  commit of the branch: `chore: install loopwright`.
- **Otherwise a dirty tree is a stop, not a stash.** Unless you are on the branch
  and every dirty file is one that onboarding writes (`.loopwright/onboarding.yml`,
  `.loopwright/map.yml`, `.loopwright/personas/`): an interrupted phase left them,
  and its commit takes them. `CLAUDE.md` is the person's here (section 2).
- **No remote:** do every phase, then say that the branch has nowhere to go.

## 2. Status, and the phase it names

First ask where onboarding stands: `node .loopwright/loop/cli.mjs onboard status --json`.
Exit 0 is complete, 1 is not complete (the JSON is still printed), 2 is an
error: report it and stop. The skill does the phase that `next` names, then asks
`status --json` again. That is the whole of resuming.

- From the interview on, a session that enters there first runs `survey --json`
  and `node .loopwright/loop/cli.mjs commands`, which write nothing.
- One commit per phase, when `next.phase` moves on. The survey and the interview
  are one: `chore(onboarding): survey and interview`. The check's comes when
  `next` becomes `personas`, and the last when `status` exits 0. `git add` only
  the files of the list above that `git status --porcelain` shows changed (for a
  `CLAUDE.md` that is a link, the target), then `git commit -m "chore(onboarding): <phase>"`.
  An interruption can leave two phases in one tree: one commit, naming both.
  A `CLAUDE.md` that `git status` shows changed when a phase starts, before you
  call the CLI in it, is the person's: stop. One that a CLI call changed is the
  CLI's: it goes in the commit of that phase, and what `onboard add` writes in the
  first commit after it. Anything else changed: stop.
- Exit 0 and the person asked for a refresh or an add (`/onboard refresh <area>`,
  `/onboard add <path>`): section 9, which is not a second run of this one. Else, if
  `gh pr list --repo <owner>/<repo> --head chore/onboarding --state open` finds a PR, give its link and
  stop. Else section 8. Never a second PR.

## 3. Survey (`next.action` is `start`)
```bash
node .loopwright/loop/cli.mjs onboard start
node .loopwright/loop/cli.mjs survey --json
```

## 4. Interview (`next.action` is `answer`)

Ask one question at a time, in the order `next.key` gives. Each carries a
proposed answer and where it came from, read from the repo. Never ask what can
be read; accepting is one word.

| key | Proposed answer, and its source |
|---|---|
| `areas` | `areas` of the survey. If `unplaced` has files, show them: do they go to `rest`? |
| `product` | One sentence from the README, a manifest or a `CLAUDE.md`. Name the file. |
| `never` | Nothing, unless a `CLAUDE.md` says so: quote it. A rule with no code can only come from the person. |
| `offLimits` | Generated or vendored paths, as the repo's files say. Name what you saw. |
| `replacing` | Paths marked as legacy or deprecated. Empty is fine. |
| `commands` | With no gate: from the build files, CI workflows and README. Name them. |
| `shortcuts` | With no gate: the seven acts in this language; `next.expects` has the keys. |
| `names` | Blank for everyone: the CLI fills each blank. Every area has two, `rest` included. |

The skill saves each answer before it asks the next, as the JSON that
`next.expects` describes:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard answer <key> --input -
<the answer>
JSON
```

A refusal about the shape is fixed by the coordinator. A refusal about the
content goes back to the person. "I don't know" is an answer: leave the key
empty where the CLI takes it empty, otherwise propose what the code shows, and
list it under "Nobody checked" in the PR.

## 5. Map (`next.action` is `map`)

Dispatch one `area-mapper` (sonnet, read-only) per area in `next.areas`, in one
message. Give each its id and paths from `map.yml`, the ids and paths of the
other areas, the product sentence, `never`, `offLimits`, and the output of
`node .loopwright/loop/cli.mjs commands`. `rest` has no paths: give it
`next.rest` (at most 200 files, and the total). With a total of 0 there is
nothing to map: send no mapper, and send the report
`{ "area": "rest", "does": "No tracked file is left that no area covers." }`
yourself.

Each mapper answers with one JSON object. The coordinator passes the JSON on as
it is. A reply inside a code fence is taken out of the fence; nothing inside is
changed.

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard map --input -
<the report of one area>
JSON
```

- **Refused:** the REFUSED lines go back to the same area's mapper: continue that
  agent when the host can, otherwise dispatch a new one with the area, its
  report and the lines. At most twice. Then the area is reported as not mapped.
- The coordinator never dispatches an area that `status` does not list as
  missing. If one is not mapped, commit what was saved, say which, and stop.

## 6. Check (`next.action` is `check`)

Run `node .loopwright/loop/cli.mjs onboard check`; it may take minutes. A command that cannot run (exit code 126 or 127, or
output that says not found or no such file, or a folder that is not there) is
not a red test: the REFUSED lines go back to that area's mapper as in section 5,
at most twice, and its new report replaces the test. Then `check` again. The
skill never edits a report itself.

A test that runs and fails goes to the person: the area, the command and the
last lines of the output. Only the person says why it is red today; the skill
never invents a reason. Record it in their own words ("I don't know" included):

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard check --input -
{ "red": { "<area>": "<the reason, as the person said it>" } }
JSON
```

If they would rather fix the cause first, stop.

## 7. Personas (`next.action` is `personas`)

Dispatch one `persona-writer` (opus, read-only) per entry of `personas.missing`,
in one message: the area, the role, the name that `map.yml` gives it, and the
answers of the interview. The writer of a reviewer also gets the history it
cannot read: the lines of `git log --oneline -30 -- <the area's paths>`, whole
(none for `rest`). The writer picks the fixes.

Each writer answers with one JSON object, passed on as it is:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard personas --input -
<{ "area", "role", "body" }>
JSON
```

A refusal goes back as in section 5, at most twice. Then that persona is
reported as not written and the rest go on.

## 8. The PR

First settle `personas.proposals`: show the person each persona and its
`.proposed.md`, ask which one, and take that one (delete the proposal, or move it
over the persona). Only their choice does either. Commit it.

```bash
git push -u origin chore/onboarding
gh pr create --repo <owner>/<repo> --draft --base <default branch> --head chore/onboarding --title "chore: onboard this repo" --body-file <file outside the repo>
```

Leave `--draft` out only when `node .loopwright/loop/cli.mjs commands` lists a
gate. The person merges; you never do. With no remote, skip the push and say so.
Push plain, always. Only when it is refused because the earlier PR of the branch
was squash merged or rebased (it is merged and none is open), use
`git push --force-with-lease -u origin chore/onboarding`. Never `-f`.
The body, from `map.yml` and `contradicts` in `status --json`:

- **Areas**: each with its paths and what it does.
- **Who is who**: the coordinator, and each area's two names.
- **Rules and their evidence**: every rule with its `path:line`, then `never` and
  `offLimits` marked as said by the person.
- **Red today**: each red area with the reason given, or "nothing".
- **Nobody checked**: areas not mapped, every `contradicts` line, relations read
  and not run, files of `rest` past the 200 given, and answers of "I don't know".
- **Read the personas.** From here on they direct the agents: ask the person to
  read each file in `.loopwright/personas/` before merging.

## 9. Refresh or add (`/onboard refresh <area>`, `/onboard add <path>`)

For a repo that is onboarded and has moved on. Do section 1, cutting `chore/onboarding`
again from the default branch when its PR was merged. Show the person
`node .loopwright/loop/cli.mjs audit`, which writes nothing, then the one the
person asked for, each in its own block:

```bash
node .loopwright/loop/cli.mjs onboard refresh <area>
```

```bash
node .loopwright/loop/cli.mjs onboard add <path> [--id <id>]
```

An add also asks for `rest` again, because files may leave it: say so to the
person. Then sections 2 to 8, which ask for that area alone: its report, its
check, its two personas. The mapper of a refresh also gets the old report of the area from
`map.yml` and the lines that `audit` printed for it: it keeps what still holds.
A persona that the person changed is kept, with the proposal beside it.

After an add, `status` has `next.action` `links` and lists `next.scans`, each
`{ area, to }`, until every scan came. Send one `area-mapper` (sonnet,
read-only) for each, in one message. Give it the area's paths, the relations that
`map.yml` already holds for it, the id and paths of the new area, and the output
of `node .loopwright/loop/cli.mjs commands`; it looks only for references to the
new area, and answers with this shape and not the full report of `area-mapper.md`.
Each reply is passed on as it is; REFUSED lines go back to the same mapper, at
most twice:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard map --links <new> --input -
{ "area": "<other area>", "relations": [ { "to": "<new>", "type": "<imports|published-by|consumes|exposed-by|shares-infra>", "detail": "<what it uses>", "evidence": "<path:line>" } ] }
JSON
```

Only relations to the new area, each with its evidence, are taken. One PR, as in section 8.
