# 118: Issues and the integration are two settings

RFC: #116 · Branch: task/118-settings · Base: feat/rfc-116-issues-and-board

## Spec

Today `tracker.provider` (`github` or `agentask`) says everything about where work is tracked. This task adds two keys, `tracker.integration` (`agentistics` or `none`, default `none`) and `tracker.issues` (`true` or `false`, default `true`), accepted in the user file and in the project file. `resolveSettings` (`.loopwright/tracker/lib/settings.mjs:72`) keeps answering `provider`, `source` and `url` for its callers (`command.mjs:57`, `agentask.mjs:50`, `which.mjs:60`), and now also answers `issues`, `board` and `mirrored` (both on), from the files alone, for #120. This task decides and reports: nothing makes an issue.

Decisions the plan takes (flagged in the hand-off):
- **The old key is read as both new ones, per file.** A file with `provider: agentask` says `integration: agentistics` and `issues: false`; `provider: github` says `integration: none` and `issues: true`. Each of the two keys is then settled on its own, closest first (project, user, default). So a closer file's `provider` wins both keys (A3), and `issues: true` in the user file does not turn the issues on next to a project `provider: agentask`.
- **A file that says `integration: none` also says `issues: true`** unless it writes `issues` itself. `integration: none` with `issues: false` in the same file is refused. The final answer is also refused when it is issues off with no board, naming the file that set `issues: false` (a project `issues: false` over a user file that says nothing is this case).
- **`provider` next to `integration` or `issues` in one file is refused**, so a file never says it twice. The files may differ: user `provider`, project `integration` is fine.
- **`provider` in the answer** is `agentask` when the board is on, else `github`. **`source`** is where `integration` came from, or where `issues` came from when `integration` is the default; `flag` when `--tracker` is given.
- **`--tracker`** sets the tracker as it always did and never turns mirroring on. With `agentask`: `board` true, `mirrored` true only if the files say both on, else `issues` false. With `github`: `issues` true, `board` false, `mirrored` false. Both files are still checked in full, and a config that asks for neither is refused even when the flag decides, as every other wrong key is today.
- **No release note**: nothing here is usable before #120 makes the issues, and the last PR of a novelty carries its note (`.changeset/README.md`).

### Acceptance criteria
- [ ] **A1** Resolve each row of the table → the issues and the board that the row says
      Check: one test for each row in `settings.test.mjs`
- [ ] **A2** Resolve every pair of a user file and a project file that only use `provider`, the missing one included → the same tracker, source and address as before the change
      Check: a test goes through all the pairs, with the expected answers written out
- [ ] **A3** Put `issues: true` in the user file and `provider: agentask` in the project file → board alone, as that project file has always meant
      Check: a test, and its opposite: `integration: agentistics` in the user file and `provider: github` in the project file → issues alone
- [ ] **A4** Write `provider` next to a new key in one file, an unknown value, or a config that asks for neither → exit 2, naming the file and what to write
      Check: one test for each, reading the message
- [ ] **A5** Resolve with `--tracker agentask` and nothing in the files → board, not mirrored
      Check: a test
- [ ] **A6** Run `which` with both on → its first line is `tracker: agentistics board, mirrored in issues (<the setting that decided>)`. With a single tracker that line is as it was before, and the note shown once teaches the new keys
      Check: tests in `which.test.mjs`
- [ ] **A7** Read `tracker.md` → it has the two keys, the table, and the old key with what it means
      Check: `doc.test.mjs`, which already asks the page for each key that the files take

### Out of scope
- Making, finding or closing any issue (#120).
- Who opens the specialists, in a session of Agentistics or not (#134). `workers.provider` keeps its place and its values, and `resolveWorkers` is untouched.
- `tracker.agentask.url` does not change and stays in the user file only (`misplaced`, `settings.mjs:23`).
- A release note, `command.mjs`, and the adapters: they read `provider` and keep working.

## Implementation plan

Every step runs `cd .loopwright && npx vitest run` (after `npm ci --prefix .loopwright` once), and the last one also `node .loopwright/scripts/run-report.mjs lint`. Run each test first and see the expected failure.

### Step 1: accept and validate the two keys (A4, first two cases)
- **Test first**: in `.loopwright/tests/tracker/settings.test.mjs`, rows of `INVALID` (line 59): `integration` unknown (`{ user: { tracker: { integration: 'jira' } } }`, and the same in the project) expects `[YML, '"tracker.integration"', 'jira', 'agentistics or none']`; `issues: 'yes'` expects `[JSN, '"tracker.issues"', 'true or false']`; `provider` next to `integration`, and next to `issues`, in the user file and in the project file, each expects the file, both key names and what to write (`integration: agentistics`, and `issues: false` for the board alone); `integration: none` with `issues: false` in one file expects the file and `integration: agentistics`. Also a valid pair across files (user `provider`, project `integration`) is not refused. Update the two "accepted:" rows (lines 81-82) to `tracker.provider, tracker.integration, tracker.issues, tracker.agentask.url, workers.provider)` and `tracker.provider, tracker.integration, tracker.issues)`. Expected failure today: unknown key `tracker.integration`.
- **Then**: export `INTEGRATIONS = ['agentistics', 'none']`; add `integration: oneOf(INTEGRATIONS)` and `issues: checkBoolean` (`[...]` a message `"<key>" must be true or false, not <value>`) to `USER_TREE` and `PROJECT_TREE` (`settings.mjs:19-20`), after `provider`. Add `conflicts(file, doc)`, run for both files in `problemsOf` (`settings.mjs:50`) next to `check`, guarded by `isMap(doc?.tracker)`: `provider` with either new key, and `integration: none` with `issues: false`, each with the message naming `file` and what to write.
- **Files**: `.loopwright/tracker/lib/settings.mjs`, `.loopwright/tests/tracker/settings.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run`

### Step 2: resolve issues and board (A1, A2, A3, A4 third case, A5)
- **Test first**: in `settings.test.mjs`: (A1) `it.each` over the six rows of the table, asserting `{ issues, board, mirrored }`, the row of `issues: false` with no integration asserting the refusal (exit 2, naming the file, and `integration: agentistics`); (A2) a test that goes through the 3x3 pairs of user and project `provider` (missing, `github`, `agentask`) with the 9 expected `{ provider, source, url }` written out, plus `issues`/`board` for each; (A3) user `issues: true` with project `provider: agentask` is board alone, and user `integration: agentistics` with project `provider: github` is issues alone; (A4) project `issues: false` over an empty user file, and user `issues: false` alone, are refused naming the file that set it; (A5) `{ flag: 'agentask' }` gives `board` true, `issues` false, `mirrored` false; the same flag with both on in the files gives `mirrored` true; flag `github` over both on gives `issues` alone. The existing precedence table (line 17) stays as it is. Expected failure: `issues`/`board` are undefined.
- **Then**: in `resolveSettings`, read each file's `tracker` as a pair (`integration`, `issues`) through one helper that turns `provider`, and `integration: none` without `issues`, into its pair; settle each key over `[project, user]`, defaults `none` and `true`; refuse when the result has neither (naming the file of the `issues` source); fold the flag in as the decision above; return `{ provider, source, url, issues, board, mirrored }`. Keep `source` and `sourceLabel` as they are (`settings.mjs:69`).
- **Files**: `.loopwright/tracker/lib/settings.mjs`, `.loopwright/tests/tracker/settings.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run`

### Step 3: `which` says both (A6)
- **Test first**: in `.loopwright/tests/tracker/which.test.mjs`: user `integration: agentistics` gives first line `tracker: agentistics board, mirrored in issues (user setting)`, and the same in the project file gives `(project setting)`; `--tracker agentask` over it keeps `(--tracker flag)` and the mirrored line; `integration: agentistics` with `issues: false` prints `tracker: agentask (user setting)`, and `issues: true` alone prints `tracker: github (user setting)`, as before. Change the hint test (line 96) to expect `tracker:\n  integration: agentistics` in the note (and keep `workers:\n  provider: agentistics`), and that it is not shown when only `issues` is set. Expected failure: the first line is `tracker: agentask (...)`.
- **Then**: in `run` (`which.mjs:59`) take `mirrored` too and print the mirrored line when it is true; replace `provider: agentask` in `HINT` (`which.mjs:15`) with `integration: agentistics`, and add one line saying `issues: false` turns the issues off. The hint condition (`source !== 'default'`) stays.
- **Files**: `.loopwright/tracker/commands/which.mjs`, `.loopwright/tests/tracker/which.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run`

### Step 4: the page (A7)
- **Test first**: in `.loopwright/tests/tracker/doc.test.mjs`: the key list (line 124) becomes `tracker.provider`, `tracker.integration`, `tracker.issues`, `tracker.agentask.url`, `workers.provider`; a new test reads the page and expects each row of the table (the six cases, by `grep` of its cells) and the words that say the old key is read as both new ones; the yaml blocks are resolved as today, and a new `yaml` block with `integration: agentistics` must resolve to `mirrored` true. Update the "Keys" claim test (line 99) if the sentence changes. Expected failure: the page does not name `tracker.integration`.
- **Then**: in `docs/loopwright/tracker.md` (109 lines now, the test caps it at 149): the "Turn the board on" block uses `integration: agentistics`; add the table of the RFC and the sentence on `issues`; rewrite the "Keys" bullet (line 24) for both files, and say that `provider` is the old key read as both (`agentask` is `integration: agentistics` and `issues: false`, `github` is `integration: none` and `issues: true`), that it cannot sit next to a new key in one file, and that `--tracker` never turns mirroring on; fix "Who wins" (line 22) and the hint paragraph (line 34). No em dash.
- **Files**: `docs/loopwright/tracker.md`, `.loopwright/tests/tracker/doc.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run && cd .. && node .loopwright/scripts/run-report.mjs lint`
