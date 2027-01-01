# 114: The fake board lists the real statuses and leaves empty notes out

RFC: #113 · Branch: task/114-fake-board-statuses · Base: main

## Spec

The fake Agentistics board of the suite (`.loopwright/tests/support/fake-board*.mjs`) was written before loopwright met a real install. Run against a real Agentistics 2.275.0, two answers differed: the real board lists five statuses (`todo`, `in_progress`, `blocked`, `in_review`, `done`), the fake lists those plus `backlog` and `abandoned`; and a real piece with no notes has no `notes` field, where the fake sends `notes: ""`. Code that leaned on either would pass here and fail there.

This task makes the fake follow the real board on those two answers only. `STATUS_IDS` (`.loopwright/tests/support/fake-board-routes.mjs:6`) becomes the five, and `addPieceTo` (`.loopwright/tests/support/fake-board-routes.mjs:24`) stops writing `notes: ''`; `editPiece` already sets `notes` when a string is sent (`.loopwright/tests/support/fake-board-routes.mjs:73`). `backlog` and `abandoned` become what they are on a real board: extra statuses a board may have. The tests that put a card or a piece in one of them add it to `book.statuses` first, the way `agentask-show.test.mjs:47` already adds `qa`, and keep every assertion. The adapter under `.loopwright/tracker/` is not touched (RFC Non-goals).

No changeset: the change is to tests only.

### Acceptance criteria
- [ ] **A1** Ask a new fake board for `GET /api/tasks/statuses` → it lists exactly `todo`, `in_progress`, `blocked`, `in_review`, `done`, in that order
      Check: a test in `.loopwright/tests/tracker/fake-board-routes.test.mjs` compares the whole list of ids. It was seen to fail before the change
- [ ] **A2** Add a piece and read the card → the piece has no `notes` key. Write notes on it and read again → `notes` holds that text
      Check: a test reads the card through the route both times, and the first read asserts that the key is absent, not that it is empty. It was seen to fail before the change
- [ ] **A3** Set a piece to `backlog` or `abandoned` through the route of a new fake board → refused with `unknown_status`. Add the status to the board's list first → accepted
      Check: one test covers both halves
- [ ] **A4** Run the tests that put a card or a piece in `backlog` or `abandoned` (`agentask-show`, `agentask-lease`, `agentask-finish` and `queue-replay`) → each one adds that status to the board's list first, and asserts what it asserted before
      Check: in the diff of those four files, only setup lines change, and no test is removed, skipped or renamed
- [ ] **A5** Look at the diff → no file outside the paths above changes, apart from this task's own spec
      Check: `git diff --name-only origin/main...HEAD` lists nothing under `.loopwright/tracker/`, `.loopwright/loop/` or `.loopwright/scripts/`
- [ ] **A6** Run the whole suite and the gate → green, with no threshold, baseline or policy changed
      Check: `npm run quality` at the root of the repo

### Out of scope
- Any file under `.loopwright/tracker/`, `.loopwright/loop/`, `.loopwright/scripts/`, and `.loopwright/tests/support/fake-board.mjs` (not in the task's paths). The adapter keeps `backlog`/`abandoned` in `OPEN` (`.loopwright/tracker/adapters/agentask-where.mjs:6`) and `AS_IS` (`.loopwright/tracker/adapters/agentask-read.mjs:5`).
- The `UNSTARTED` list in `.loopwright/tests/support/fake-board-shared.mjs:13`: it keeps `backlog`, since a board may still have it.
- Statuses a test leaves off the list on purpose (`a_custom_one`, `unlisted`, `waiting_review`): they stay unlisted.
- A helper for adding a status: the existing convention is a direct `book.statuses.push(...)`.
- Other differences between the fake and the real board; a changeset.

## Implementation plan

Every step is verified with `cd .loopwright && npx vitest run <file>` for the file it touches, then the whole suite `cd .loopwright && npx vitest run`. Each step leaves the whole suite green.

### Step 1: the four tests list `backlog`/`abandoned` before using it (A4)
Done first, while the fake still lists both, so the suite stays green before and after; a duplicate entry in `book.statuses` is harmless until Step 2 removes the default one.
- **Test first**: none new; this step only adds setup lines. Run the four files before the edit and record that they pass; they must pass unchanged after Step 2 too.
- **Then**: add one setup line per place, of the form `board.fake.book.statuses.push({ id: 'abandoned', label: 'abandoned' });`, and change nothing else (no assertion, no test name, no `it.each` table):
  - `.loopwright/tests/tracker/agentask-show.test.mjs:58` — before the `for` loop over `['backlog', 'blocked', 'abandoned', 'done']`, push `backlog` and `abandoned`.
  - `.loopwright/tests/tracker/agentask-lease.test.mjs:52` and `:61` — in both `it.each` bodies, right after `boardCtx()`, push `abandoned`. Unconditional: for `done` it is a second listed status, and `a_custom_one` stays off the list.
  - `.loopwright/tests/tracker/agentask-finish.test.mjs:110` — in `setUp`, before `piece(board, tasks[0]).status = status`, push `abandoned`. `waiting_review` stays off the list.
  - `.loopwright/tests/tracker/queue-replay.test.mjs:99` — right before `piece(board, tasks[1]).status = 'abandoned'`, push `abandoned` (after `restart()`, which keeps the same `book`, `.loopwright/tests/support/fake-board.mjs:64`).
- **Files**: `.loopwright/tests/tracker/agentask-show.test.mjs`, `.loopwright/tests/tracker/agentask-lease.test.mjs`, `.loopwright/tests/tracker/agentask-finish.test.mjs`, `.loopwright/tests/tracker/queue-replay.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/agentask-show.test.mjs tests/tracker/agentask-lease.test.mjs tests/tracker/agentask-finish.test.mjs tests/tracker/queue-replay.test.mjs`, then `cd .loopwright && npx vitest run`. `git diff` of the four files shows only added `statuses.push` lines.

### Step 2: the fake lists the five real statuses (A1)
- **Test first**: in `.loopwright/tests/tracker/fake-board-routes.test.mjs:13-16`, rename nothing but change the expected list to `['todo', 'in_progress', 'blocked', 'in_review', 'done']` (whole list, `toEqual`). In `.loopwright/tests/tracker/board.test.mjs:18-19`, which follow from the old list, expect `statuses[0]` to be `{ id: 'todo', label: 'todo' }` and a length of 5. Run both: they fail, the first with the seven-id list received. Record that failure for A1.
- **Then**: `.loopwright/tests/support/fake-board-routes.mjs:6` becomes `const STATUS_IDS = ['todo', 'in_progress', 'blocked', 'in_review', 'done'];`. `KEPT` (line 7) stays as is.
- **Files**: `.loopwright/tests/support/fake-board-routes.mjs`, `.loopwright/tests/tracker/fake-board-routes.test.mjs`, `.loopwright/tests/tracker/board.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/fake-board-routes.test.mjs tests/tracker/board.test.mjs`, then `cd .loopwright && npx vitest run` (the four files of Step 1 still pass with the same assertions; `agentask-check.test.mjs:30` still finds `in_review` to remove).

### Step 3: an unlisted status is refused until it is listed (A3)
- **Test first**: one new `it` in the `fake board pieces and comments` describe of `.loopwright/tests/tracker/fake-board-routes.test.mjs`: make a card and a piece through the routes; for each of `backlog` and `abandoned`, POST `{ id, status }` to `/api/tasks/<card>/subtasks` and expect `[400, 'unknown_status']` (`status`, `body.message`); then `board.book.statuses.push({ id: status, label: status })`, POST again and expect `body.ok` true and the piece's status (read through `GET /api/tasks/<card>`) to be that status. It passes on Step 2's code, since `setStatus` already checks `book.statuses` (`.loopwright/tests/support/fake-board-routes.mjs:55`); to see it bite, it fails on the pre-Step-2 list.
- **Then**: no source change.
- **Files**: `.loopwright/tests/tracker/fake-board-routes.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/fake-board-routes.test.mjs`, then `cd .loopwright && npx vitest run`.

### Step 4: a piece has no `notes` until notes are written (A2)
- **Test first**: one new `it` in `.loopwright/tests/tracker/fake-board-routes.test.mjs`: make a card, add a piece through `POST /api/tasks/<card>/subtasks`, read `GET /api/tasks/<card>` and assert `'notes' in body.task.subtasks[0]` is `false` (absent, not empty); POST `{ id, notes: 'file.md' }`, read again and expect `body.task.subtasks[0].notes` to be `'file.md'`. It fails: the first read has `notes: ''`. Record that failure for A2.
- **Then**: `.loopwright/tests/support/fake-board-routes.mjs:24` drops `notes: ''` from the piece literal. Nothing else: `editPiece` (line 73) already writes it. The existing test at `.loopwright/tests/tracker/fake-board-routes.test.mjs:52` and `board.test.mjs:33-37` write notes before reading them, so they are unaffected; no adapter code reads `piece.notes` (`grep -rn notes .loopwright/tracker` finds only the write at `.loopwright/tracker/adapters/agentask-tasks.mjs:62`).
- **Files**: `.loopwright/tests/support/fake-board-routes.mjs`, `.loopwright/tests/tracker/fake-board-routes.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/fake-board-routes.test.mjs`, then `cd .loopwright && npx vitest run`.

### Step 5: the whole gate, and the diff stays in its paths (A5, A6)
- **Test first**: none; this step checks.
- **Then**: no change. Confirm `git diff --name-only origin/main...HEAD` lists only `docs/specs/issue-114.md`, `.loopwright/tests/support/fake-board-routes.mjs` and files under `.loopwright/tests/tracker/` — nothing under `.loopwright/tracker/`, `.loopwright/loop/` or `.loopwright/scripts/`, and no `.loopwright/baseline.json`, config or threshold change.
- **Files**: none
- **Verify**: `npm run quality` at the repo root (that is `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`; the commands it runs are lint, tests, audit, duplication, per `node .loopwright/loop/cli.mjs commands`), then `git diff --name-only origin/main...HEAD`.
