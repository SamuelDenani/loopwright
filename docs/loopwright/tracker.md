# Where RFCs and tasks live

Loopwright keeps each RFC and each task in a tracker. GitHub issues are the default and need nothing from you. The other choice is the Agentistics board on your own machine, which is opt-in and experimental.

The skills reach the tracker only through `node .loopwright/tracker/cli.mjs`, so they work the same on both. Run it with no arguments to list every command. The opinion behind this is T10 in [principles.md](principles.md), and the flow it serves is in [loop-harness.md](loop-harness.md).

## Turn the board on

You need Agentistics running on this machine, at a version from the list under "What is supported". Put this in `~/.loopwright/config.yml`:

```yaml
tracker:
  provider: agentask
```

The board is expected at `http://localhost:47291`. If yours is elsewhere, add `agentask:` with a `url:` under `tracker:`. To pin a repo to the board for everyone who clones it, put this in `.loopwright/config.json` instead:

```json
{ "tracker": { "provider": "agentask" } }
```

- **Who wins.** The `--tracker` flag, then the project file, then the user file, then `github`. The flag exists on the commands that take no reference: `which`, `check` and `create-rfc`.
- **A reference decides for itself.** `12` or `#12` is a GitHub issue. `t-...` is an RFC and `s-...` is a task on the board. So the setting is only read when an RFC is created.
- **Keys.** The user file takes `tracker.provider`, `tracker.agentask.url` and `workers.provider`. The project file takes `tracker.provider` only. Any other key is refused with its name, and none of them can change what the gate demands (P7). `workers.provider` chooses where the loop's specialists run. Its page comes with worker mode (#70).
- **Check it.** `which` says what is in use and which setting decided. `check` asks the tracker, and for the board it also checks the version and the statuses the loop uses.

```bash
node .loopwright/tracker/cli.mjs which
node .loopwright/tracker/cli.mjs check
```

When nothing is set anywhere and Agentistics is on the machine, `which` adds a note on how to turn the board on. It shows once per machine and then stops. Setting `provider` anywhere, `github` included, also stops it.

## What lives where

| | GitHub issues | Agentistics board |
|---|---|---|
| Text | the issue body. The first body of an RFC is kept as a comment | files in `docs/rfcs/<slug>/`: `rfc.md`, `original.md`, `tasks/`, `index.json`. The card keeps a summary and the path |
| Status | open or closed | `todo`, `in_progress`, `in_review`, `blocked`, `done` |
| Comments | issue comments | comments on the card or the task |
| PR link | `Closes #N`, or `Part of #N` off the default branch, in the PR body | a link on the card. The PR body carries `Loopwright-Task: agentask:s-...` |
| Ids | `12` | `t-...` and `s-...` |
| Blockers and parent | sub-issues and blocked-by, through `gh api` | blockers on the board. Titles and files are in `index.json` |
| Labels | `rfc`, `task`, and any you add | `rfc` on the card. Task labels such as `ops` are in `index.json` |
| Lease | none | on the card |

The board has no way to look a task up by its id, and whoever reviews the PR has no board. So the text is in the repo, and `index.json` turns `s-...` into a file. Commands that take an `s-...` need the RFC folder in your checkout: the skills keep it on the RFC's feature branch.

## One RFC, from nothing to a finished task

Write each text in a file first. Every command prints the reference on its first line, and the address on the second. Use that line as `<rfc>`, `<task-1>` and `<task-2>` in the lines after it.

```bash
node .loopwright/tracker/cli.mjs create-rfc --title "Faster search" --body-file deliberation.md
node .loopwright/tracker/cli.mjs write <rfc> --body-file refined.md
node .loopwright/tracker/cli.mjs add-task <rfc> --title "Index the titles" --body-file task-1.md
node .loopwright/tracker/cli.mjs add-task <rfc> --title "Use it in the search box" --body-file task-2.md --blocked-by <task-1>
node .loopwright/tracker/cli.mjs show <rfc>
node .loopwright/tracker/cli.mjs text <task-1>
node .loopwright/tracker/cli.mjs start <task-1>
node .loopwright/tracker/cli.mjs trailer <task-1> --base main
node .loopwright/tracker/cli.mjs pr <task-1> --url https://github.com/you/repo/pull/7 --state open
node .loopwright/tracker/cli.mjs comment <task-1> --body-file note.md
node .loopwright/tracker/cli.mjs pr <task-1> --url https://github.com/you/repo/pull/7 --state ready
node .loopwright/tracker/cli.mjs finish <task-1> --pr 7
node .loopwright/tracker/cli.mjs start <task-2>
node .loopwright/tracker/cli.mjs block <task-2> --reason "waits for a decision of the author"
node .loopwright/tracker/cli.mjs reconcile <rfc>
node .loopwright/tracker/cli.mjs renew <rfc>
node .loopwright/tracker/cli.mjs release <rfc>
```

- `write` keeps the first text once. `show` prints JSON with each task's state, labels and blockers.
- `trailer` prints the line for the PR body. `finish` is refused (exit 1) until GitHub says that PR is merged, on both trackers.
- On the board, `finish` also files the session that did the work on the task, if none is filed. It reads `AGENTOP_MANAGED_ID`, then `CLAUDE_CODE_SESSION_ID`, or `--session`. The board refuses `done` without one, and the merge stands.
- For the RFC's own PR into the default branch, use `trailer <rfc>` and then `finish <rfc> --pr <n>`. On the board that closes the piece `Land on <default branch>`, and the card closes with it.
- `start`, `renew`, `release` and `pr` do nothing on GitHub. `renew` and `release` are about the lease, below.
- Exit codes: `0` fine, `1` refused, `2` could not run, `3` the tracker could not be asked. No tasks is `0` with an empty list.

## When the board is down

- `create-rfc`, `write`, `add-task`, `start` and `show` stop with exit 3. The message names the address and `--tracker github`. Nothing falls back by itself.
- `comment`, `pr`, `block` and `finish` wait instead. They are written to `~/.loopwright/tracker/queue/<owner>--<repo>.jsonl`, and the command says so. The next command that reaches the board replays them in order. One the board refuses is dropped, reported, and kept in a `.dropped.jsonl` file beside the queue.
- `reconcile` replays the queue, then matches the PRs to the tasks by the trailer in the PR body. It finishes a task whose PR merged. Everything else that disagrees is printed and left alone.
- The lease on a card lasts 30 minutes. Its holder is the clone and its worktrees together, so the sessions of one clone share it. Another clone or machine is told who holds it and until when. A lease is never taken over: wait, or ask the holder to `release`. `renew` before each step. The id that names this computer is in `~/.loopwright/tracker/machine-id`. If you delete it, the old lease runs out within 30 minutes.

## What is supported

- Agentistics from 2.273.0 up to, not including, 3.0.0. A version outside it is refused with this range. The adapter also checks the shape of every answer, and a shape it does not know counts as the board not answering.
- One machine at a time. A board lives on one machine, so a card made elsewhere is not found, and the error says so.
- Issues work wherever `gh` works. Cloud sessions use issues: they have no board. A project that pins `agentask` in its project file stops there, with exit 3, until you pass `--tracker github`.
- The adapter sends no credentials, follows no redirect and gives up after 10 seconds. It never deletes, takes over a lease, or writes to the card's repository.

## Try it on a real install

1. Set the user file as above, then run `which` and `check`. `check` prints the version it found. If it refuses, its message says what to fix.
2. Follow the path above with a throwaway RFC called "Loopwright trial". Skip the `pr` and `finish` lines unless you have a real PR that is merged.
3. Look at the board. You should see a card `<owner>/<repo>: Loopwright trial` with the label `rfc`, one piece for each task, and the piece `Land on <default branch>`.
4. Abandon the card by hand when you are done. Loopwright never deletes one.

If anything differs from this page, please open an issue and say what the board answered.

## What was never run on a real board

All of this was proven on a fake board built from the public source of Agentistics 2.275.0, and with a fake `gh` for GitHub. It has not yet been run against a real board, or against real GitHub sub-issue and blocked-by routes. The parts most likely to differ are the shapes of the board's answers, filing a session on `finish`, and how the lease behaves when two machines meet.
