# 121: PRs, finish and reconcile keep the mirror in step

RFC: #116 · Branch: task/121-prs-finish · Base: feat/rfc-116-issues-and-board

## Spec

With the board and issues both on, a PR must name the task **and** its issue, and the issue must be open or closed as the board says. Three commands change, all in the board adapter and all through `adapters/mirror.mjs` (#120), which is the only file that asks GitHub about the mirror. The board stays the truth: every write to GitHub comes after the write to the board, and a GitHub that fails after the board was written is a line, never a failure (RFC #116: "a mirror that is only late is a line in the output, and `reconcile` fixes it").

- **`trailer`** (`agentask.mjs:64`, today `Loopwright-Task: agentask:<ref>` only) prints, for a mirrored task or for the RFC, the issue line first (`Closes #N` when `--base` is the default branch, `Part of #N` otherwise; same test as `github.mjs:91`) and the `Loopwright-Task` line second. A ref that should have an issue and has none in `index.json` is exit 1 naming the command that makes it. With the board alone the answer is the one line of today.
- **Which task a PR carries** (`finish` at `agentask-finish.mjs:46`, `reconcile` at `agentask-reconcile.mjs:30`): one new function in `lib/trailers.mjs`, `carriedBy(body, find)`. The `Loopwright-Task` lines decide; only a body with none is read through its issue lines, `find(number)` being `findByIssue` (`rfc-folder.mjs:78`) on the index. An issue number that the index does not know names nothing (so `Closes #4` on a PR of another repo still closes the task as before). `finish` refuses, with the refusal it already has (`:49`), a PR whose issue line names another task.
- **`finish`** keeps its two halves: `resolveFinish` asks GitHub and the checkout, `finish` asks only the board (queued entries replay it, `agentask.mjs:50`). The issue is closed by a third step that only the *direct* path runs: the `apply` that the command and `reconcile` reach is wrapped in `agentask.mjs`, the `apply` that `replayQueue` reaches is not. So a queued `finish` that is replayed touches nothing on GitHub, and the next `reconcile` closes the issue (A6). The step: read the issue (`GET issues/N`); closed → nothing; else comment `done in #<pr>, merged into <base>` unless the issue already has a comment with exactly that body (the only reading of comments: it is what makes the rerun post one comment, not two), then `PATCH state=closed, state_reason=completed`. A `TrackerError` from GitHub in this step becomes the last line `#N is still open: <why>. Run finish again, or reconcile, to close it.` and the exit stays 0. `finish` on a task that is already done still runs the step, so it closes an issue that was left open. The landing piece has no issue; the RFC's issue is closed by GitHub (`Closes #N` into the default branch) or by `reconcile`.
- **`reconcile`** does what it does (`reconcileTasks`, `lib/reconcile.mjs:38`), then, only when the RFC is mirrored (its folder records an `issue`, or the settings say `mirrored`), compares each issue (the RFC's, with the card's status, and each task's, with its piece's status, read from the board *after* the finishes) in this table. `reconcileTasks` gets one optional parameter, `also: async () => lines`, that runs after the tasks, so the github adapter is unchanged.

| Board | Issue | `reconcile` |
|---|---|---|
| done | open | closes it as completed (no comment: reconcile may not know the PR) |
| abandoned | open | closes it as not planned |
| done or abandoned | reopened by a person (`state_reason: reopened`) | prints it, left alone |
| not finished | closed by a person | prints it, the task stays as it is, the issue is not reopened |
| any | gone (404/410) or moved (301, another `repository_url`, or the number is a PR) | prints it, makes no new one |
| any | no number in the index | takes the one with the marker (`findMirror`, records the number with `setMirror`), or prints the `add-task` (`write` for the RFC) to run again |
| done | closed | nothing to say |

A failure of GitHub on one issue is a line for that issue (`could not be checked (<why>)`), not an exit: the board is the truth and nothing is missing from it. Exit stays 0 for every mirror line (the only exit 1 of `reconcile` is still a refused finish).

Decisions the plan takes (flag them in the hand-off):
- **Mode.** As in #120, a task is mirrored when its RFC's folder records an `issue`; the RFC itself when the folder records one or the settings say `mirrored`. So a board-alone run makes no extra call to GitHub, and every existing test is unchanged.
- **Ref of the landing piece** in `trailer`: the RFC's issue line and the `Loopwright-Task` line of the ref given.
- **Repository of the issue**: a number whose `issues` (task or RFC) is not `origin` is left alone (no call); the upstream repository is out of scope.
- **`reconcile` writes `index.json`** only when it adopts an issue by its marker (the number that #120 would have written).

### Acceptance criteria
- [ ] **A1** Ask for the `trailer` of a mirrored task and of its RFC, on and off the default branch → both lines, with `Closes` or `Part of`. With the board alone → the one line of today
      Check: a test for each
- [ ] **A2** Ask for the `trailer` of a task that should have an issue and has none → exit 1, naming the command to run again
      Check: a test
- [ ] **A3** Finish and reconcile with a PR whose two lines name different tasks → the `Loopwright-Task` line decides. With only an issue line → the task is found through the index, and one that names the issue of another task is refused
      Check: tests in `mirror-finish.test.mjs` and `mirror-reconcile.test.mjs`
- [ ] **A4** Run `finish` → the board is written before the issue. GitHub failing in between → exit 0, with one line that says the issue is still open. Run it again → the issue is closed, with one comment and not two
      Check: a test that reads the order of the calls
- [ ] **A5** Run `reconcile` on each row of the table → what the row says
      Check: one test for each row
- [ ] **A6** Queue a `finish` with the board down, then replay it → no call to GitHub during the replay. Then `reconcile` → the issue is closed
      Check: a test

### Out of scope
- Following PRs or issues in an upstream repository.
- Reading comments, edits or labels of the issue (beyond looking for our own `done in #<pr>` comment, and `state`, `state_reason`, `repository_url` of the issue).
- Closing the RFC's issue from `finish` (GitHub does it through `Closes`; `reconcile` is the fallback), commenting from `reconcile`, and updating the text of an issue (no status or text is copied).
- The github adapter, `create-rfc`, `write`/`add-task` (#120), `docs/` and the skills (#123), `.loopwright/baseline.json`, lockfiles, thresholds. `lib/command.mjs`, `lib/board-run.mjs` and `lib/queue.mjs` do not change.

## Implementation plan

Verify for every step: `cd .loopwright && npx vitest run` (after `npm ci --prefix .loopwright`) and `node .loopwright/scripts/run-report.mjs lint`. Before the PR: `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs` (lint, tests, audit, duplication; no typecheck). Each step leaves them green; "seen to fail first" means the named failure, before the change. Test numbers used below, with `boardCtx({ tracker: 'integration: agentistics', repo })` and `rfcWithTasks(board, 'One', 'Two')`: the RFC's issue is #1, task One's #2, task Two's #3; the landing piece has none.

### Step 1: the fake repository can close, comment, lose and move issues, and serve pulls
- **Test first**: extend `.loopwright/tests/tracker/fake-repo.test.mjs`: `PATCH issues/N {state:'closed', state_reason}` sets both and returns the issue; a new issue has `state_reason: null` and `repository_url: 'https://api.github.com/repos/o/r'`; `POST issues/N/comments {body}` stores it and `GET issues/N/comments?per_page=100&page=1` lists them (`{ id, body, author_association:'OWNER' }`), empty by default; `repoRoutes({ pulls })` also answers `GET pulls/N` and the first page of the pull list, as `pullRoutes` does (`fake-pulls.mjs:16`); helpers `close(n, reason)`, `reopen(n)` (state open, `state_reason: 'reopened'`), `remove(n)` (single `GET` is `bad('HTTP 404', 1)`, and the list skips it), `move(n)` (`repository_url` of another repository), `comments(n)`; `failOn('PATCH issues/2')` and `lostAfter` count the new writes too. Expected failure: the routes answer `undefined`.
- **Then**: in `.loopwright/tests/tracker/fake-repo.mjs` add those routes and helpers (`write(key, …)` for the two new writes, so `failOn` uses the key `"PATCH issues/2"`); `repoRoutes({ issuesOn, now, pulls = [] })`.
- **Files**: `.loopwright/tests/tracker/fake-repo.mjs`, `.loopwright/tests/tracker/fake-repo.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/fake-repo.test.mjs`, then the full suite.

### Step 2: `carriedBy`, the one reader of which task a PR carries
- **Test first**: in `.loopwright/tests/tracker/trailers.test.mjs`, `describe('carriedBy')`: with `find = (n) => ({ '2': 's-a', '3': 's-b' })[n]`: `Closes #3\nLoopwright-Task: agentask:s-a` → `['s-a']` (the line decides); `Part of #3` → `['s-b']`; `Closes #2\nPart of #3` → `['s-a', 's-b']`; `Closes #99` → `[]` (unknown); `Closes #3\nCloses #3` → `['s-b']` once; a trailer inside a fence is not read (reuse the fenced body of the existing test at `trailers.test.mjs:46`); no body → `[]`. Expected failure: `carriedBy` is not exported.
- **Then**: in `.loopwright/tracker/lib/trailers.mjs` add `export function carriedBy(body, find)`: `const { agentask, github } = trailersOf(body); return agentask.length ? agentask : [...new Set(github.map(find).filter(Boolean))];`. Nothing else changes.
- **Files**: `.loopwright/tracker/lib/trailers.mjs`, `.loopwright/tests/tracker/trailers.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/trailers.test.mjs`, then the full suite.

### Step 3: `trailer` prints the issue line too (A1, A2)
- **Test first**: in `trailers.test.mjs`, `describe('the trailer of a mirrored task')`, `boardCtx` + `repoRoutes()` + `rfcWithTasks`:
  - **A1**: `trailer <task One> --base main` → `Closes #2\nLoopwright-Task: agentask:<ref>`; `--base feat/x` → `Part of #2` on the first line. The same for the RFC's card: `Closes #1` / `Part of #1` with `Loopwright-Task: agentask:<card>`. The landing piece: `Closes #1` and its own ref. Each answer read back by `trailersOf` gives `{ agentask: [ref], github: ['2'] }`.
  - **Board alone** (`tracker: 'provider: agentask'`, same repo): the answer is exactly the one line, `board.calls` is empty (no call to GitHub).
  - **A2**: delete the `issue` of task One from `docs/rfcs/my-rfc/index.json` (rewrite the file): code 1, the message contains `tracker add-task <card> --title "One" --body-file <file>`, and `writes(board)` and `posts(board)` are unchanged. The RFC (delete `issue` of the RFC, settings still joint): code 1, contains `tracker write <card> --body-file <file>`. With a ref whose folder is not in the checkout and the settings joint: code 1 naming the branch to check out (`missing`, `rfc-folder.mjs:150`); with the board alone it is still the one line (the existing test at `trailers.test.mjs:74`).
  Expected failure: the answer is one line.
- **Then**: in `.loopwright/tracker/adapters/mirror.mjs` add `export async function trailer(env, ref, { base })`: `hit = findByPiece(root, ref) ?? findByCard(root, ref)`; the RFC's folder is `hit`; mirrored = `hit ? Boolean(hit.index.issue) || (ref.startsWith('t-') && env.mirrored) : env.mirrored`; not mirrored → `Loopwright-Task: agentask:${ref}`; the number is `hit.task?.issue ?? (landing or card → hit.index.issue)`; none → `TrackerError(..., 1)` with the `again` text the writes already print (`agentask-write.mjs:75`, `agentask-tasks.mjs:73`); no folder while `env.mirrored` → `missing(ref)`; else `[`${base === (await defaultBranch(ctx)) ? 'Closes' : 'Part of'} #${number}`, line].join('\n')`. In `agentask.mjs:64`, `trailer: (ref, input) => trailer(env, ref, input)`.
- **Files**: `.loopwright/tracker/adapters/mirror.mjs`, `.loopwright/tracker/adapters/agentask.mjs`, `.loopwright/tests/tracker/trailers.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/trailers.test.mjs tests/tracker/mirror.test.mjs`, then the full suite.

### Step 4: `finish` finds the task through the index (A3, finish half)
- **Test first**: new `.loopwright/tests/tracker/mirror-finish.test.mjs`. Helper `scene(body, { base })`: joint `boardCtx` with `repoRoutes({ pulls: [prOf(9, { merged: true, body, base })] })`, `rfcWithTasks`, a session as in `agentask-finish-trailer.test.mjs:7`. Cases: (a) `Closes #3\nLoopwright-Task: agentask:<One>`: `finish <One> --pr 9` → code 0, One done, Two untouched (the line decides over the issue line); (b) the same PR, `finish <Two>` → code 1, the message names One's ref and the `Loopwright-Task:` fix, `board.fake.requests` has no write and `writes(board)` is empty; (c) `Part of #3` only: `finish <One>` → code 1 naming Two, nothing written; `finish <Two>` → code 0; (d) `Closes #99`: `finish <One>` → code 0 as before; (e) for the card, `Closes #1` finishes the landing piece (its own branch rule unchanged). Expected failure: (b) and (c) finish the wrong task.
- **Then**: in `agentask-finish.mjs:46`, `const carried = carriedBy(pull.body, (n) => findByIssue(ctx.root, n, repoName(ctx))?.ref);` (imports `carriedBy`, `findByIssue`, `repoName` from `../lib/repo.mjs`); the check at `:49` reads `carried`. The message stays.
- **Files**: `.loopwright/tracker/adapters/agentask-finish.mjs`, `.loopwright/tests/tracker/mirror-finish.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/mirror-finish.test.mjs tests/tracker/agentask-finish-trailer.test.mjs tests/tracker/agentask-finish.test.mjs`, then the full suite.

### Step 5: `finish` closes the issue after the board (A4)
- **Test first**: in `mirror-finish.test.mjs`, `describe('finish and the issue (A4)')`:
  - **Order**: hook `board.fake.requests.push` (non-GET) and `board.calls.push` (non-GET) into one `order` array, as `mirror-again.test.mjs:34` does. `finish <One> --pr 9` → code 0; the first entry of `order` is `board`, the entries after it are `repo` ×2 (`POST issues/2/comments` with body `done in #9, merged into main`, then `PATCH issues/2`), and `repo.issues[1]` is closed with `state_reason: 'completed'`; the answer still starts with `<One>: done, PR #9 merged into main` and ends with a line starting `#2: closed`.
  - **Between**: `repo.failOn('PATCH issues/2')`: code 0, One is done on the board, the comment is posted, the issue is open, and the last line contains `#2 is still open` and `Run finish again`. Run it again: code 0, the answer says `already done`, the issue is closed, and `repo.comments(2)` has exactly one entry.
  - **Already closed** (the PR closed it with `Closes #2`: `repo.close(2)`): no `POST`, no `PATCH`; a finish on a task that was done with its issue open (rerun) closes it.
  - **Landing piece** (`finish <card> --pr 9` with the tasks done): no call that names an issue (the landing piece has none); **board alone**: `writes(board)` empty and `board.calls` has no `issues/` path; **no number recorded** for a mirrored task: code 0 and a line saying its issue is not recorded and `reconcile` finds it.
  Expected failure: the issue is still open, no `repo` write.
- **Then**: in `mirror.mjs`, `export async function closeIssue(env, entry)`: returns `[]` unless `entry.piece` is a task of a mirrored RFC whose `issues` is `origin` (`findByPiece`; the landing piece, `hit.task === null`, and a board-alone folder return `[]`); `GET issues/N`; a `TrackerError` anywhere is caught and becomes `[line]`; a closed issue → `[]`; else list `issues/N/comments`, post `done in #<pr>, merged into <base>` unless one has that exact body, then `PATCH`; returns `[`#N: closed, done in #<pr>`]`. In `agentask.mjs`: `const applied = told(url, apply, …)` stays what `replay` uses; add `const finished = async (entry, options) => { const said = await applied(entry, options); return entry.command === 'finish' ? [said, ...(await closeIssue(env, entry))].join('\n') : said; };` and return `apply: finished`; `finish: async (ref, input) => finished(await resolve('finish', ref, input))` (`:69`), so `runOnBoard`'s `adapter.apply` (`board-run.mjs:14`) and `reconcile`'s `wrapped.finish` close the issue and `replay` does not. The comment is looked for by exact body only; no other text of the issue is read.
- **Files**: `.loopwright/tracker/adapters/mirror.mjs`, `.loopwright/tracker/adapters/agentask.mjs`, `.loopwright/tests/tracker/mirror-finish.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/mirror-finish.test.mjs tests/tracker/agentask-finish.test.mjs tests/tracker/finish.test.mjs`, then the full suite.

### Step 6: a queued `finish` leaves the issue alone, `reconcile` closes it later (A6)
- **Test first**: in `mirror-finish.test.mjs`, `describe('finish with the board down (A6)')`: `scene` as above; `await board.fake.stop()`; `finish <One> --pr 9` → code 0, the answer starts with `queued`, `writes(board)` is empty; `await board.fake.restart()`; `const before = board.calls.length; const { report } = await agentaskAdapter(board.ctx).replay();` → `report` is non-empty (the entry was replayed), One is `done`, `board.calls.length === before` (no call to GitHub) and `repo.issues[1].state === 'open'`. Expected failure: none (a characterization test: it bites if `replay` were given the wrapped `apply`, which the test checks by temporarily swapping it, then undoing). The `reconcile` half of A6 is written in Step 8, with the code that closes the issue.
- **Then**: nothing (Step 5 already keeps `replay` on the unwrapped `apply`).
- **Files**: `.loopwright/tests/tracker/mirror-finish.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/mirror-finish.test.mjs`, then the full suite.

### Step 7: `reconcile` finds the task through the index (A3, reconcile half)
- **Test first**: new `.loopwright/tests/tracker/mirror-reconcile.test.mjs` with `scene(pulls)` (joint board, `rfcWithTasks('One','Two')`, `repoRoutes({ pulls })`, a session). Case A3: PR 11 merged, body `Closes #3\nLoopwright-Task: agentask:<One>` → One is finished ("finished, PR #11"), Two is not; PR 12 merged with only `Part of #3` → Two is finished by it (through the index); PR 13 with only `Closes #99` → names nothing, so nothing is finished by it. Expected failure: Two is finished by PR 11 (or PR 12 finishes nothing).
- **Then**: in `agentask-reconcile.mjs:30`, `names: (pull) => carriedBy(pull.body, (n) => findByIssue(ctx.root, n, repoName(ctx))?.ref)`. The RFC's own issue resolves to the card ref, which the landing task already has in `names` (`:27`).
- **Files**: `.loopwright/tracker/adapters/agentask-reconcile.mjs`, `.loopwright/tests/tracker/mirror-reconcile.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/mirror-reconcile.test.mjs tests/tracker/reconcile-board.test.mjs tests/tracker/reconcile-safety.test.mjs`, then the full suite.

### Step 8: `reconcile` compares each issue with the board (A5, and the second half of A6)
- **Test first**: in `mirror-reconcile.test.mjs`, `describe('each row of the table (A5)')`, `scene([])`, statuses set with `piece(board, ref).status = …` and the issues with the fake's helpers; each test also asserts `writes(board)`:
  1. done / open: One `done`, issue #2 open → code 0, output contains `#2` and `closed as completed`, issue closed with `state_reason: 'completed'`, no comment.
  2. abandoned / open: One `abandoned` → closed with `not_planned`.
  3. done / reopened by a person: `repo.close(2)` then `repo.reopen(2)`; One `done` (and a second test with `abandoned`) → output says it was reopened by a person, `writes(board)` is empty.
  4. not finished / closed by a person: `repo.close(3, 'completed')`, Two `in_review` → output says it was closed by a person, Two is still `in_review`, issue #3 still closed, no `PATCH`.
  5. gone: `repo.remove(2)` → output says it is gone, `repo.issues` unchanged and no `POST issues`; moved: `repo.move(2)` → says it moved; a number that is a PR (`pull_request` set) → says it moved.
  6. no number, found: delete `issue` of task One from `index.json`, the issue #2 still has its marker → output says it was taken, `index.json` has `issue: '2'` again, no `POST issues`; an issue with the marker written by `seed({ author_association: 'NONE' })` is not taken; no number, not found (`repo.remove(2)`): output contains `tracker add-task <card> --title "One" --body-file <file>`, no issue is made. The RFC's own number missing: `tracker write <card> --body-file <file>`.
  7. done / closed: `reconcile` → the output is exactly `<card>: the tracker and the PRs agree`, and `board.calls` holds only `GET`s.
  Also: the card `done` (all pieces done) with the RFC issue open → closes #1; the board alone → no call to GitHub beyond today's (`board.calls` paths are `repo`, `pulls…` only); GitHub failing on one `GET issues/2` (`repo.failOn('GET issues/2')`) → a line for #2, the others are checked, code 0. Plus **A6, second half** (moved here from Step 6): the queued `finish` of Step 6, replayed, then `reconcile` → #2 is closed. Expected failure: the output says `agree` and no issue is touched.
- **Then**: in `lib/reconcile.mjs` add `also` to `reconcileTasks({ …, also })`: after the loop, `lines.push(...(await also?.() ?? []))` (a thrown non-refusal keeps the lines in front as it does at `:48`). In `mirror.mjs` add `export async function syncIssues(env, folder, rfc, read)`: for the card (`index.issue`, status `read.card.status`, label `rfc`, `since` = `read.card.createdAt`) then each task of the index that is on the board; per item: no number → `findMirror` (label `task`/`rfc`) and `setMirror(root, slug, ref|null, { issues, issue })`, else the `again` line; number → `GET issues/N` (`error.http` 404/410 gone, 301 moved; `repository_url` or `pull_request` moved), then the rows of the table, `PATCH state/state_reason` for rows 1 and 2; each item in its own `try`, a `TrackerError` becomes its line. In `agentask-reconcile.mjs:29` pass `also: () => (mirrors ? syncIssues(env, folder, rfc, board.card(rfc)) : [])`, where `mirrors = env.mirrored || folder.index.issue` and the card is read *again*, after the finishes (so the function takes `env`, whose `board` and `mirrored` it needs: change the signature to `reconcile(env, rfc, …)`, which `agentask.mjs:74` already passes).
- **Files**: `.loopwright/tracker/lib/reconcile.mjs`, `.loopwright/tracker/adapters/mirror.mjs`, `.loopwright/tracker/adapters/agentask-reconcile.mjs`, `.loopwright/tests/tracker/mirror-reconcile.test.mjs`, `.loopwright/tests/tracker/mirror-finish.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/mirror-reconcile.test.mjs tests/tracker/mirror-finish.test.mjs tests/tracker/reconcile-board.test.mjs tests/tracker/reconcile-safety.test.mjs tests/tracker/reconcile-failures.test.mjs`, then the full suite.

### Step 9: release note and the gate
- **Test first**: `tests/release-notes.test.mjs` already checks the note format (`.changeset/README.md`); add `.changeset/mirror-finish-reconcile.md` first and run it, so that a malformed note fails before the PR.
- **Then**: the note: `"loopwright": minor`, `feat: trailer, finish and reconcile keep the mirror issue in step.` Run `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`. Baseline, thresholds and policy untouched; check `duplication` (the new tests share `scene` helpers through `mirror-finish.test.mjs` and `mirror-reconcile.test.mjs`: if `jscpd` flags them, move the shared `scene` to `tests/tracker/flow-support.mjs`, not a threshold).
- **Files**: `.changeset/mirror-finish-reconcile.md`
- **Verify**: `cd .loopwright && npx vitest run tests/release-notes.test.mjs`, then the whole gate command above.

Order note: Step 6's `reconcile` half and Step 8's table live in the same test file; Step 6 commits only the replay half (green), Step 8 adds the `reconcile` half together with its code, so every step ends green.
