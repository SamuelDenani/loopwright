# Where RFCs and tasks live

Loopwright keeps each RFC and each task in a tracker. GitHub issues are the default and need nothing from you. The other choice is the Agentistics board on your own machine, which is opt-in and experimental.

The skills reach the tracker only through `node .loopwright/tracker/cli.mjs`, so they work the same on both. Run it with no arguments to list every command. The opinion behind this is T10 in [principles.md](principles.md), and the flow it serves is in [loop-harness.md](loop-harness.md).

## Turn the board on

You need Agentistics running on this machine, at a version from the list under "What is supported". Put this in `~/.loopwright/config.yml`:

```yaml
tracker:
  integration: agentistics
```

That keeps the RFCs in the board and mirrors them in GitHub issues too. The two settings below say which of the two you get. The board is expected at http://localhost:47291. If yours is elsewhere, add `agentask:` with a `url:` under `tracker:`. To pin a repo to the board for everyone who clones it, put this in `.loopwright/config.json` instead:

```json
{ "tracker": { "integration": "agentistics" } }
```

`integration` is `agentistics` or `none` (the default). `issues` is `true` (the default) or `false`. Together they give six cases:

| `integration` | `issues` | What you get |
|---|---|---|
| `none` | `true` | issues alone |
| `none` | not set | issues alone |
| not set | not set | issues alone |
| `agentistics` | `true` | the board, mirrored in issues |
| `agentistics` | not set | the board, mirrored in issues |
| `agentistics` | `false` | the board alone |

`issues: false` with no board asks for no tracker at all, so it is refused (exit 2), and the message names the file.

- **Who wins.** Each of `integration` and `issues` is settled on its own: the project file, then the user file, then its default. The `--tracker` flag beats both files. `--tracker` never turns mirroring on: `--tracker agentask` is the board, mirrored only if the files say both on, and `--tracker github` is issues alone. The flag exists on the commands that take no reference: `which`, `check` and `create-rfc`.
- **A reference decides for itself.** `12` or `#12` is a GitHub issue. `t-...` is an RFC and `s-...` is a task on the board. So the setting is only read when an RFC is created.
- **Keys.** The user file takes `tracker.provider`, `tracker.agentask.url` and `workers.provider`, and also `tracker.integration` and `tracker.issues`, and refuses any other key by name. The project file takes `tracker.provider`, `tracker.integration` and `tracker.issues`: any other `tracker` key and any `workers` key is refused, and the rest of that file belongs to the gate. None of these keys can change what the gate demands (P7). `workers.provider` chooses where the loop's specialists run. Its page is [workers.md](workers.md).
- **The old key.** `provider` is the old key, read as both new ones: `agentask` is `integration: agentistics` and `issues: false`, and `github` is `integration: none` and `issues: true`. A closer file's `provider` therefore wins both keys. It cannot sit next to `integration` or `issues` in one file, which is refused with the keys named. Two files may differ: `provider` in the user file and `integration` in the project file is fine.
- **Check it.** `which` says what is in use and which setting decided, and on a second line which repository every GitHub call goes to (`repository: <owner>/<repo>`). `check` asks the tracker, and for the board it also checks the version and the statuses the loop uses.

```bash
node .loopwright/tracker/cli.mjs which
node .loopwright/tracker/cli.mjs check
```

`which` prints that second line whatever the tracker is, and reads only git, with no network. Every call the loop makes to GitHub names that repository, which is `origin`, so in a fork the loop works on the fork and not on upstream. If a bare `gh` here would not mean `origin`, `which` exits 1 and prints the line that fixes it: `gh repo set-default <owner>/<repo>`, or `unset GH_REPO` when that variable points elsewhere. Without a usable `origin` it exits 3 and says how to add one.

When nothing is set anywhere and Agentistics is on the machine, `which` adds a note on how to turn the board on. It shows once per machine and then stops. Setting `integration`, `issues` or `provider` anywhere, `none` and `github` included, also stops it, because then a setting decided.

## What lives where

| | GitHub issues | Agentistics board | Board with issues |
|---|---|---|---|
| Text | the issue body. The first body of an RFC is kept as a comment | files in `docs/rfcs/<slug>/`: `rfc.md`, `original.md`, `tasks/`, `index.json`. The card keeps a summary and the path | the board's files. The issue keeps a summary and the path |
| Status | open or closed | `todo`, `in_progress`, `in_review`, `blocked`, `done` | open or closed, copied from the board |
| Comments | issue comments | comments on the card or the task | the board only |
| PR link | `Closes #N`, or `Part of #N` off the default branch, in the PR body | a link on the card. The PR body carries `Loopwright-Task: agentask:s-...` | `Closes #N` or `Part of #N` with the `Loopwright-Task` line |
| Ids | `12` | `t-...` and `s-...` | `t-...` and `s-...`, and the issue number in `index.json` |
| Blockers and parent | sub-issues and blocked-by, through `gh api` | blockers on the board. Titles and files are in `index.json` | the board only |
| Labels | `rfc`, `task`, and any you add | `rfc` on the card. Task labels such as `ops` are in `index.json` | both |
| Lease | none | on the card | the board only |

The board has no way to look a task up by its id, and whoever reviews the PR has no board. So the text is in the repo, and `index.json` turns `s-...` into a file. Without the RFC folder in your checkout, `text`, `add-task`, `reconcile` and every command that takes an `s-...` are refused, and `show` leaves out the labels of the tasks. The skills keep the folder on the RFC's feature branch.

## One RFC, from nothing to a finished task

Write each text in a file first. `create-rfc` and `add-task` print the reference on the first line and the address on the second. Use that reference as `<rfc>`, `<task-1>` and `<task-2>` in the lines after it. `comment` prints the id of the comment first, which you can hand back as `--replace` to edit it in place.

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

- `write` keeps the first text once. `--slug` names the RFC folder on the board. `show` prints JSON with each task's state, labels and blockers.
- `trailer` prints the lines for the PR body: `Closes #N` or `Part of #N` when the task has an issue, and always `Loopwright-Task: agentask:...`. `finish` is refused (exit 1) until GitHub says that PR is merged, on both trackers.
- On the board, `finish` also files the session that did the work on the task, if none is filed. `--session` wins, then `AGENTOP_MANAGED_ID`, then `CLAUDE_CODE_SESSION_ID`. The board refuses `done` without one, and the merge stands.
- For the RFC's own PR into the default branch, use `trailer <rfc>` and then `finish <rfc> --pr <n>`. On the board that closes the piece `Land on <default branch>`, and the card closes with it.
- `start`, `renew`, `release` and `pr` do nothing on GitHub. `renew` and `release` are about the lease, below.
- Exit codes: `0` fine, `1` refused, `2` could not run, `3` the tracker could not be asked. No tasks is `0` with an empty list.

## Sending work upstream

In a fork, open or find the issue in the original project, then link it to the task once. `link` reads that issue once and never writes there.

```bash
node .loopwright/tracker/cli.mjs link <task-1> --issue up/proj#7
node .loopwright/tracker/cli.mjs trailer <task-1> --base dev --repo up/proj
```

- `trailer ... --repo up/proj` prints the short form, `Closes #7`. Put it in the PR body. `trailer` without `--repo` never mentions the issue, so merging in the fork closes nothing upstream.
- Open the PR by hand, from a branch made from upstream's own, without `.loopwright/` and `docs/rfcs/`.
- A closing keyword has no effect in a PR whose base is not the default branch, so then the maintainer closes the issue.

## When one side is missing

- `create-rfc`, `write`, `add-task`, `start`, `show`, `renew`, `release`, `reconcile` and `check` stop with exit 3, and `write` and `add-task` make no issue. The message names the address and `--tracker github`. Nothing falls back by itself.
- `comment`, `pr`, `block` and `finish` wait instead. They are written to `~/.loopwright/tracker/queue/<owner>--<repo>.jsonl`, and the command says so. The next command that writes to the board, or `reconcile`, replays them in order. One the board refuses is dropped, reported, and kept in a `.dropped.jsonl` file beside the queue. A queued `finish` leaves the issue alone, and the replay asks only the board.
- GitHub down on `write` or `add-task` is exit 3, and the message says what is written and names the same command to run again, which finishes the job.
- GitHub down after the task is closed is exit 0, with a line that the issue is still open. Run `finish` again, or `reconcile`.
- A run that died after the issue was made finds it by its marker when run again, and makes no second issue.
- Issues turned off in `origin` is refused (exit 1) before anything is written.
- GitHub closing the issue because the PR merged needs nothing.
- `reconcile` replays the queue, then matches the PRs to the tasks by the trailer in the PR body. It finishes a task whose PR merged. With issues it also closes the issue of a task that is done as completed, and of one that is abandoned as not planned.
- `reconcile` prints and leaves alone an issue that a person closed while the task is not done, or reopened while it is done. An issue that is gone or moved is printed too, and no new one is made.
- The lease on a card lasts 30 minutes. Its holder is the clone and its worktrees together, so the sessions of one clone share it. Another clone or machine is told who holds it and until when. A lease is never taken over: wait, or ask the holder to `release`. `renew` before each step. The id that names this computer is in `~/.loopwright/tracker/machine-id`. If you delete it, the old lease runs out within 30 minutes.

## What is supported

- Agentistics from 2.269.0 up to, not including, 3.0.0. A version outside it is refused with this range. Below 2.275.0 the code was read and compared, not run. The adapter also checks the shape of every answer, and a shape it does not know counts as the board not answering.
- One machine at a time. A board lives on one machine, so a card made elsewhere is not found, and the error says so.
- Issues work wherever `gh` works. Cloud sessions use issues: they have no board. A project that pins `agentask` in its project file stops there, with exit 3, until you pass `--tracker github`.
- The adapter sends no credentials, follows no redirect and gives up after 10 seconds. It never deletes, and it never takes over a lease.

## Try it on a real install

All of this has run on a fake board and a fake `gh`, and not yet been run on a real fork or a real board. That includes the issue routes: sub-issues, blocked-by and the mirror. The parts most likely to differ are the shapes of the board's answers, filing a session on `finish`, and the lease when two machines meet.

Use a fork of your own, on a throwaway branch, with `gh auth status` green and the user file set as above. `write` and `add-task` put `docs/rfcs/loopwright-trial/` in the checkout.

1. Turn issues on in the fork, since new forks have them off: `gh repo edit <owner>/<fork> --enable-issues`. Or open `https://github.com/<owner>/<fork>/settings` and tick Features, Issues.
2. Run `node .loopwright/tracker/cli.mjs which`, then `node .loopwright/tracker/cli.mjs check`. `check` prints the board's version. If it refuses, its message says what to fix.
3. Run `node .loopwright/tracker/cli.mjs create-rfc --title "Loopwright trial" --body-file deliberation.md`, then the other lines of "One RFC" above. Skip the `pr` and `finish` lines unless you have a real PR that is merged.
4. Look at the issues of the fork: the issue of the RFC and one for each task, with the labels `rfc` and `task`, and the line `Mirror of agentask:` in each body.
5. Look at the PR body: it has `Part of #N` or `Closes #N`, and the `Loopwright-Task` line.
6. Look at the board: the card `<owner>/<repo>: Loopwright trial` with the label `rfc`, one piece for each task, and the piece `Land on <default branch>`.
7. Undo it, since the code never deletes an issue or a card. Close the issues by hand as not planned: `gh issue close <n> --reason "not planned"`.
8. Check the board, abandon the card by hand, delete `docs/rfcs/loopwright-trial/`, then leave the branch and delete the branch.

If anything differs from this page, please open an issue and say what the board answered.
