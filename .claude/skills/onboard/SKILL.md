---
name: onboard
description: Onboard this repo once so that the loop's agents know where they are. Surveys the repo, interviews the person, maps each area, writes a builder and a reviewer persona per area, runs each area's test once, and opens one PR that the person merges. Resumes from wherever the last run stopped. Usage - /onboard.
---

# Onboard this repo

You are the coordinator. The CLI writes every file; agents and the person only
give it JSON. The skill never edits `map.yml`, `onboarding.yml` or a persona by
hand, and it never writes to `.loopwright/config.json`, the baseline, a
threshold or the verdict. If the repo contradicts the config, tell the person
and change nothing. Exit codes of the CLI: 0 fine, 1 refused (for `status`: not
complete), 2 could not run. A refusal prints one `REFUSED` line per problem.

## 1. Branch

The state lives on `chore/onboarding`, so be on it before you read the state.

```bash
gh repo view --json defaultBranchRef --jq .defaultBranchRef.name
git symbolic-ref --short refs/remotes/origin/HEAD
git status --porcelain
git fetch origin chore/onboarding
```

- **Default branch:** the first command, then the second (without `origin/`),
  then ask the person. Never assume `main`.
- **The branch:** here, `git switch chore/onboarding`. Only on `origin`,
  `git switch --track -c chore/onboarding origin/chore/onboarding`. Nowhere,
  `git switch -c chore/onboarding <default branch>`.
- **The layer is not committed** (`git ls-files .loopwright` prints nothing, as
  after the installer): show the `git status --short` list, ask once, and with a
  yes make those files the first commit of the branch, `chore: install loopwright`.
- **Otherwise a dirty tree is a stop, not a stash.** Unless you are on the branch
  and every dirty file is one that onboarding writes (`.loopwright/onboarding.yml`,
  `.loopwright/map.yml`, `.loopwright/personas/`, `CLAUDE.md` or the file it links
  to): an interrupted phase left them, and its commit takes them.
- **No remote:** do every phase, then say that the branch is ready and has
  nowhere to be pushed.

## 2. Status, and the phase it names

The first thing you ask the CLI is where onboarding stands:

```bash
node .loopwright/loop/cli.mjs onboard status --json
```

Exit 0 is complete, 1 is not complete (the JSON is still printed), 2 is an
error: report it and stop (a new clone needs `npm ci --prefix .loopwright` first). The skill does the phase that `next` names, and asks
`status --json` again when it is done. That is the whole of resuming.

- Every phase from the interview on needs `survey --json` and `commands`, which
  write nothing. A session that enters there runs them first, once.
- One commit per phase, when `next.phase` moves on: `git add` only the files of
  the list above that `git status --porcelain` shows changed (for a `CLAUDE.md`
  that is a link, the target), then `git commit -m "chore(onboarding): <phase> phase"`.
  Anything else changed: stop.
- Exit 0: if `gh pr list --head chore/onboarding --state open` finds a PR, give
  its link and stop. Else section 8. Never a second PR.

## 3. Survey (`next.action` is `start`)

```bash
node .loopwright/loop/cli.mjs onboard start
node .loopwright/loop/cli.mjs survey --json
node .loopwright/loop/cli.mjs commands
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
| `names` | Blank for everyone: the CLI fills each blank. The person may name anyone. |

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
other areas, the product sentence, `never`, `offLimits`, and `loop commands`.
`rest` has no paths: give it `next.rest` (at most 200 files, and the total).

Each mapper answers with one JSON object. The coordinator passes the JSON on as
it is. A reply inside a code fence is taken out of the fence; nothing inside is
changed.

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard map --input -
<the report of one area>
JSON
```

- A report is saved at once, so a failed mapper costs one area.
- **Refused:** the REFUSED lines go back to the same area's mapper: continue that
  agent when the host can, otherwise dispatch a new one with the area, its
  report and the lines. At most twice. Then the area is reported as not mapped,
  and the others go on.
- The coordinator never dispatches an area that `status` does not list as
  missing. If one is not mapped, commit what was saved, say which, and stop.

## 6. Personas (`next.action` is `personas`)

Dispatch one `persona-writer` (opus, read-only) per entry of `personas.missing`,
in one message: the area, the role, the name that `map.yml` gives it, and the
answers of the interview. The writer of a reviewer is told not to open the
builder persona, and gets the history it cannot read: the lines of
`git log --oneline -20 -i --grep=fix -- <the area's paths>` (none for `rest`).

Each writer answers with one JSON object, passed on as it is:

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard personas --input -
<{ "area", "role", "body" }>
JSON
```

A refusal goes back as in section 5, at most twice. Then that persona is
reported as not written and the rest go on.

## 7. Check (`next.action` is `check`)

```bash
node .loopwright/loop/cli.mjs onboard check
```

It may take minutes. On exit 1, show the person the area, the command and the
last lines of the output. Only the person says why it is red today; the skill
never invents a reason. Record it in their own words ("I don't know" included):

```bash
cat <<'JSON' | node .loopwright/loop/cli.mjs onboard check --input -
{ "red": { "<area>": "<the reason, as the person said it>" } }
JSON
```

If they would rather fix the cause first, stop: fixing code is not onboarding.

## 8. The PR

First settle `personas.proposals`: show the person each persona and its
`.proposed.md`, ask which one, and take that one (delete the proposal, or move it
over the persona). Only their choice does either. Commit it.

```bash
git push -u origin chore/onboarding
gh pr create --draft --base <default branch> --head chore/onboarding --title "chore: onboard this repo" --body-file <file outside the repo>
```

Leave `--draft` out only when `loop commands` lists a gate. The person merges;
you never do. With no remote, skip the push and say so. The body, from `map.yml`
and `contradicts` in `status --json`:

- **Areas**: each with its paths and what it does.
- **Who is who**: the coordinator, and each area's builder and reviewer.
- **Rules and their evidence**: every rule with its `path:line`, then `never` and
  `offLimits` marked as said by the person.
- **Red today**: each red area with the reason given, or "nothing".
- **Nobody checked**: areas not mapped, every `contradicts` line, relations read
  and not run, files that went to `rest`, and answers of "I don't know".
- **Read the personas.** From here on they direct the agents: ask the person to
  read each file in `.loopwright/personas/` before merging.

End by giving the person the PR link.
