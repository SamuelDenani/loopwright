---
name: onboard
description: Onboard this repo once so that the loop's agents know where they are. Surveys the repo, interviews the person, maps each area, writes a builder and a reviewer persona per area, runs each area's test once, and opens one PR that the person merges. Resumes from wherever the last run stopped. Usage - /onboard.
---

# Onboard this repo

You are the coordinator. The CLI writes every file; agents and the person only
give it JSON. The skill never edits `map.yml`, `onboarding.yml` or a persona
by hand, and it never writes to `.loopwright/config.json`, the baseline, a
threshold or the verdict. If the repo's real tests or commands contradict the
config, tell the person and change nothing.

Below, `loop` is `node .loopwright/loop/cli.mjs`. Every call is written out in
full, so that you can copy it. Every refusal prints one `REFUSED <rule>: <what
and where>` line per problem, all at once. Exit codes: 0 fine, 1 refused (or
not complete, for `status`), 2 could not run.

## 1. Branch

The state lives on the onboarding branch, so be on it before you read it.

```bash
gh repo view --json defaultBranchRef --jq .defaultBranchRef.name
git status --porcelain
git branch --list chore/onboarding
```

- A dirty tree is a stop, not a stash. Name the files and say who owns them:
  onboarding's own files hold saved work that the person has to commit or throw
  away. Do not touch them.
- The branch exists (here or on `origin`): `git switch chore/onboarding` and go
  on in it.
- It does not: `git switch -c chore/onboarding <default branch>`. Read the
  default branch as above and never assume its name.

## 2. Status, and the phase it names

The first thing you ask the CLI, every run, is where onboarding stands:

```bash
node .loopwright/loop/cli.mjs onboard status --json
```

Exit 0 is complete, 1 is not complete (the JSON is still printed), 2 is an
error: report it and stop. Read `next`. The skill does the phase that `next` names, in
the sections below. When a phase is done, `status --json` again. That is the
whole of resuming: there is no other record, so stopping after the map and
running `/onboard` again goes on at the personas and maps nothing twice.

One commit per phase. When `next.phase` moves on, the phase before it is done:

```bash
git add -A .loopwright CLAUDE.md
git status --short
git commit -m "chore(onboarding): <phase> phase"
```

If `git status --short` shows a file that onboarding did not write, stop and
say so.

## 3. Survey (`next.action` is `start`)

```bash
node .loopwright/loop/cli.mjs onboard start
node .loopwright/loop/cli.mjs survey --json
node .loopwright/loop/cli.mjs commands
node .loopwright/loop/cli.mjs shortcuts
```

`survey --json` writes nothing. Keep it: it is where most proposed answers come
from. `commands` and `shortcuts` say what this repo runs and how it spells the
seven forbidden acts. Commit the phase.

## 4. Interview (`next.action` is `answer`)

Ask one question at a time, in the order the CLI gives it: `next.key` is the
question and `next.expects` is the shape of the answer. Each question carries a
proposed answer and where it came from, taken from what you can read. Never ask
what can be read: read it, and ask only to confirm. Accepting is one word.

| key | Proposed answer, and its source |
|---|---|
| `areas` | `areas` of the survey (workspaces, nested manifests, or the folders under each source root). If `unplaced` has files, show them and ask whether they go to `rest`. |
| `product` | One sentence from the README, a manifest description or an existing `CLAUDE.md`. Name the file. |
| `never` | Nothing, unless an existing `CLAUDE.md` says so: quote it and name the file. A rule with no line of code behind it can only come from the person. |
| `offLimits` | Generated or vendored paths: files that say they are generated, attributes of the repo, folders of vendored code. Name what you saw. |
| `replacing` | Paths named or marked as legacy or deprecated. Empty is a fine answer. |
| `commands` | Asked only with no gate. Taken from the repo's own build files, CI workflows and README. Name them. |
| `shortcuts` | Asked only with no gate. The seven acts spelled in the repo's language, marked as not measured. |
| `names` | Blank for everyone: the CLI fills each blank from its own list and keeps all of them different. The person may name anyone. |

Show the question, the proposed answer and its source, then wait. Build the
JSON from the answer and save it. The skill saves each answer before it asks the next:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard answer <key> --input -
<the JSON that next.expects describes>
JSON
```

A refusal goes back to the person with its lines, and the question is asked
again. Show the `Names:` line the CLI prints after `names`. Commit the phase
when `next.phase` moves on.

## 5. Map (`next.action` is `map`)

`next.areas` lists the areas that are missing. Dispatch one `area-mapper`
(sonnet, read-only) per area in it, all in one message so that they run in
parallel. Give each: the area's id and paths (read them from `map.yml`), the
ids and paths of the other areas, the product sentence, the repo-wide `never`,
and the output of `loop commands`. The area `rest` has no paths: it is every
tracked file that no other area claims, and the mapper is told so.

Each mapper answers with one JSON object. The coordinator passes the JSON on as
it is, and never edits it:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard map --input -
<the report of one area, as the mapper sent it>
JSON
```

Each accepted report is saved at once, so a mapper that fails costs one area.

- **Refused:** send the `REFUSED` lines back to the same area's mapper, with its
  report, and try again. At most twice. Then that area is reported as not
  mapped, and the others go on. Do not dispatch any other mapper for it.
- **Run again later:** the coordinator never dispatches an area that `status`
  does not list as missing. `status --json` names the areas still to map.
- `contradicts` is printed by the CLI and written nowhere. Keep every line for
  the PR body.

Commit what was saved. If an area is not mapped, stop here: say which, and that
`/onboard` again maps only those.

## 6. Personas (`next.action` is `personas`)

`personas.missing` lists `{ area, role }`. Dispatch one `persona-writer` (opus,
read-only) per entry, in one message. Give each: the area, the role, the name
that `map.yml` gives that role, and the answers of the interview. The writer's
own file holds the shape to follow, taken from another repo: do not add to it.
The writer of a reviewer is told not to open the builder persona, and the
writer of a builder does not need the reviewer. They write method and the
facts of the area, with paths that exist.

Each writer answers with one JSON object, passed on as it is:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard personas --input -
<{ "area", "role", "body" }, as the writer sent it>
JSON
```

A refusal goes back to the same writer with its `REFUSED` lines, at most twice;
then that persona is reported as not written and the rest go on. A persona a
person edited is kept: the CLI writes the new text beside it, and `status`
lists it under `personas.proposals`. Show it to the person and do not choose.
Commit the phase.

## 7. Check (`next.action` is `check`)

```bash
node .loopwright/loop/cli.mjs onboard check
```

It runs each area's test command once, and may take minutes. On exit 1, show
the person the area, the command and the last lines of its output exactly as
the CLI printed them. Only the person says why it is red today. The skill never
invents a reason. With their words:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard check --input -
{ "red": { "<area>": "<why it is red today, as the person said it>" } }
JSON
```

If the person would rather fix the cause first, stop. Fixing code is not part
of onboarding. Commit the phase when `status` exits 0.

## 8. The PR

Push the branch and open one PR into the default branch. The person merges it;
you never do. With no gate (`loop commands` says so) it stays a draft.

```bash
git push -u origin chore/onboarding
gh pr create --base <default branch> --head chore/onboarding --title "chore: onboard this repo" --body-file <file outside the repo>
```

Fill the body from `map.yml` and the notes you kept, with these parts:

- **Areas**: each area with its paths, and what `does` says it is for.
- **Who is who**: the coordinator, and the builder and reviewer of each area.
- **Rules and their evidence**: every rule with its `path:line`, then each
  `never` and `offLimits` line marked as said by the person.
- **Red today**: each area whose test is red, with the reason the person gave,
  or "nothing".
- **Nobody checked**: areas not mapped, every `contradicts` line, relations that
  were read and not run, source files that went to `rest`, and anything the
  person left unanswered.
- **Read the personas.** From here on they direct the agents, so ask the person
  to read each file in `.loopwright/personas/` before merging, and to change
  what is wrong.

End by giving the person the PR link.
