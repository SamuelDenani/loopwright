# 119: The RFC folder remembers issues, and a mirror is not a reference

RFC: #116 · Branch: task/119-rfc-folder · Base: feat/rfc-116-issues-and-board

## Spec

In joint mode each RFC and task has an issue that mirrors it. This task gives `index.json` the optional fields that remember them (`issues`, `issue`, `upstream`, on the RFC and on a task), makes every function that saves the index keep them, and makes the number of a mirror a refused reference. It makes no issue (#120, #121) and has no `link` command (#122).

Three things are built. (1) `lib/rfc-folder.mjs`: `checked` (`:26`) validates the new fields and names the file and field when one is wrong; `save` (`:68`, a whitelist that would drop them) and `addTask` (`:99`, which rebuilds the entry) keep them; one new `setMirror` records them; one new `findByIssue` looks a number up. (2) One new `lib/marker.mjs` writes the line `Mirror of agentask:s-3c4d. The status is on the board.` and reads it back, counting it only when `author_association` is `OWNER`, `MEMBER` or `COLLABORATOR`; it also holds the one refusal text, `#42 mirrors s-3c4d. Use s-3c4d.` (3) The refusal: `defineCommand` (`lib/command.mjs:47`), right after `parseRef` (`:57`), asks the checkout's folder (no GitHub call, exit 1); without the folder, the GitHub adapter's `getIssue` (`adapters/github-read.mjs:18`) reads the marker of the issue, and `comment`, `block`, `trailer`, `start`, `renew`, `release` and `pr`, which never read the issue, now read it first.

Decisions the plan takes (flagged in the hand-off):
- `issues` is also accepted on a task entry (A2 says all three fields go on "the RFC and on a task"); the same validators apply at both levels, and only the RFC's `issues` is used (A7).
- A folder that has `issue` but no `issues` makes no claim about the repository: no A7 refusal.
- A7 applies only when the number asked for is recorded in the folder. Other numbers are ordinary issues. If two folders record the same number, the one whose `issues` is the repository of `origin` wins; the mismatch is refused only when no folder does.
- The marker counts only as the last non-blank line of the body, trimmed. Its ref must match `[ts]-[A-Za-z0-9-]+` (the same as `parseRef`, `lib/refs.mjs:9`).
- `--blocked-by` numbers on a GitHub `add-task` reach the marker check through `getIssue`, but are not checked against the folder (a blocker is not "the reference" a command takes).
- No release note: nothing here changes what a user sees until #120 makes issues (`.changeset/README.md`: "nothing not yet proven to work").

### Acceptance criteria
- [ ] **A1** Read and save a folder that has none of the new fields → `index.json` is the same, byte for byte
      Check: a test over every function that saves the index
- [ ] **A2** Record an `issue`, an `issues` and an `upstream`, on the RFC and on a task, then run every other function that saves the index, a repeated `addTask` included → all of them are still there
      Check: tests in `rfc-folder.test.mjs`
- [ ] **A3** Put a wrong shape in one of the new fields → refused, naming the file and the field, as the other damaged fields are today
      Check: one test for each field
- [ ] **A4** Give the number of a mirror to any command that takes a reference, with the RFC folder in the checkout → exit 1, `#42 mirrors s-3c4d. Use s-3c4d.`, with no call to GitHub
      Check: a test in `mirror-ref.test.mjs` goes through every command that takes a reference
- [ ] **A5** The same without the folder in the checkout → the same refusal, by the marker of the issue, and nothing is written. `comment` and `block` read the issue first to do it
      Check: the same test, with `writes()` of the fake `gh` empty
- [ ] **A6** Use an issue that has a marker and an author from outside the repository → it is an ordinary issue
      Check: a test with each `author_association` that GitHub has
- [ ] **A7** Ask for the number of a task while `issues` names another repository than `origin` → refused, naming both
      Check: a test

### Out of scope
- Making, updating or closing issues (#120 and #121), and the `link` command (#122).
- Anything that writes the marker into an issue body (`markerLine` is only exercised by tests here).
- The `trailer` text for a mirror, `finish`/`reconcile` reading a mirror through the index (RFC #116 section 5).
- Checking `--blocked-by` numbers against the folder.
- `.loopwright/baseline.json`, lockfiles, thresholds: untouched.

## Implementation plan

Verify command for every step: `cd .loopwright && npx vitest run` (after `npm ci --prefix .loopwright`). Before the PR: `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`. Lint: `node .loopwright/scripts/run-report.mjs lint`. Each step leaves all of them green. Tests use a temp `root` (`rfc-folder.test.mjs:12`) or `ghCtx` (`tests/tracker/fake-gh.mjs:14`, its `ctx.root` is a real temp dir, so `writeRfc(ctx.root, …)` puts a folder in "the checkout").

### Step 1: a wrong shape in a new field is refused (A3)
- **Test first**: in `rfc-folder-find.test.mjs`, extend the `damaged` table (`:43`) with one row per field at each level, and assert the message also contains the field name (`issues`, `issue`, `upstream`): RFC-level `"issues":"nope"`, `"issues":3`, `"issue":42` (number, not text), `"issue":"4x"`, `"issue":"0"`, `"upstream":"o/r"`, `"upstream":"o/r#0"`; the same `issue` / `upstream` / `issues` wrong on a task entry. Expected failure today: no error is thrown (`findByCard` returns the index), so `failure(...)` is undefined.
- **Then**: in `rfc-folder.mjs` add `const FIELDS = { issues: /^[\w.-]+\/[\w.-]+$/, issue: /^[1-9]\d*$/, upstream: /^[\w.-]+\/[\w.-]+#[1-9]\d*$/ }` and `const wrongField = (o) => Object.keys(FIELDS).find((key) => o[key] !== undefined && !(typeof o[key] === 'string' && FIELDS[key].test(o[key])))`. In `checked` (`:26`): `bad(\`the "${f}" of the RFC is not ...\`)` for the index, and a per-task check that names the task ref and field, run before the generic "a task entry is wrong" line so that message keeps its text for the old cases. Keep `entry` as is for the old fields.
- **Files**: `.loopwright/tracker/lib/rfc-folder.mjs`, `.loopwright/tests/tracker/rfc-folder-find.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/rfc-folder-find.test.mjs tests/tracker/rfc-folder.test.mjs`, then the full suite.

### Step 2: every save keeps the fields; a folder without them is byte-identical (A1, A2)
- **Test first**: in `rfc-folder.test.mjs`:
  - A1: write by hand an `index.json` in the canonical form (`JSON.stringify(x, null, 2) + '\n'`) with a landing and two tasks; for each of `writeRfc` (same card, same title), `addTask` (an existing ref, same title/text, same blockers and labels), `setLanding` (same ref): save, then `expect(read('index.json')).toBe(before)`. Note: this is a characterization test and passes before the change; it guards Step 2's rewrite of `save` (check it bites by temporarily reordering keys in `save`, then undo).
  - A2: `setMirror(root, slug, null, { issues: 'o/r', issue: '41', upstream: 'a/b#7' })` and `setMirror(root, slug, 's-1', { issue: '42', issues: 'o/r', upstream: 'a/b#8' })`; then run `writeRfc` (new text), `addTask` of the same ref (repeated), `addTask` of a new ref, `setLanding`, and after each assert both levels still carry all three values and that the key order is `card, title, issues, issue, upstream, landing, tasks` (task: `ref, issues, issue, upstream, title, file, blockedBy, labels`). Also `setMirror` with a wrong shape throws exit 2 naming the field, and with an unknown ref throws exit 1. Expected failure today: `setMirror` is not exported; after adding it only, the fields vanish after the first other save.
- **Then**: in `rfc-folder.mjs`: `save` (`:68`) picks `card, title, issues, issue, upstream` (each only when defined), then `landing` (as now, only when truthy), then `tasks`. `addTask` (`:99`) builds `entry = { ref, ...pick(known, ['issues','issue','upstream']), title, file, blockedBy, labels }` (tasks already in the index are not re-ordered). New `export function setMirror(root, slug, ref, fields)`: opens the index, validates `fields` with `wrongField` (TrackerError, exit 2, names the field), merges into the RFC (`ref === null`) or the task with that ref (exit 1 when none), saves. Reuse `wrongField` from Step 1.
- **Files**: `.loopwright/tracker/lib/rfc-folder.mjs`, `.loopwright/tests/tracker/rfc-folder.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker`, then the full suite.

### Step 3: look a number up in the folder
- **Test first**: in `rfc-folder-find.test.mjs`, a `findByIssue(root, '42', 'o/r')` test: finds a task (`{ ref: 's-1', slug, issues }`), finds the RFC (`ref` is the card), returns null for an unknown number and for a checkout with no `docs/rfcs`; with two folders that both record `42`, one for `other/x` and one for `o/r`, it returns the `o/r` one; with only the `other/x` one it returns that one with `issues: 'other/x'`; a folder with `issue` and no `issues` counts as `o/r`. Expected failure: `findByIssue` is not exported.
- **Then**: in `rfc-folder.mjs`, beside `findByCard`/`findByPiece` (`:59-66`), using `scan` (`:48`) twice: first with `holds` requiring `(index.issues ?? repo) === repo`, then with any `issues`. `holds` checks the RFC (`index.issue === number` → `ref: index.card`) and each task (`task.issue === number` → `ref: task.ref`); the task's own `issues`, when present, counts instead of the RFC's. It returns `{ ref, issues }` merged into what `scan` returns, `issues` being `null` when the folder does not say.
- **Files**: `.loopwright/tracker/lib/rfc-folder.mjs`, `.loopwright/tests/tracker/rfc-folder-find.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/rfc-folder-find.test.mjs`, then the full suite.

### Step 4: the marker (A6)
- **Test first**: new file `.loopwright/tests/tracker/mirror-ref.test.mjs`, first `describe('the marker')`: `markerLine('s-3c4d')` is exactly `Mirror of agentask:s-3c4d. The status is on the board.`; `markerOf({ body: text + '\n\n' + line + '\n', author_association })` is `'s-3c4d'` for each of `OWNER`, `MEMBER`, `COLLABORATOR` and `null` for each other value GitHub has (`CONTRIBUTOR`, `FIRST_TIMER`, `FIRST_TIME_CONTRIBUTOR`, `MANNEQUIN`, `NONE`) and for a missing `author_association`; also `null` when the body is `null`, when the marker is not the last non-blank line, or when the ref is not `[ts]-…`; CRLF line ends and trailing spaces still read. Also `mirrorRefusal('42', 's-3c4d')` is a `TrackerError` with code 1 and message `#42 mirrors s-3c4d. Use s-3c4d.`. Expected failure: the module does not exist.
- **Then**: new `.loopwright/tracker/lib/marker.mjs` exporting `markerLine(ref)`, `markerOf(issue)` (last non-blank line, `TRUSTED = ['OWNER','MEMBER','COLLABORATOR']`) and `mirrorRefusal(number, ref)`. Nothing else in it (no `scripts/` import; it is tracker code).
- **Files**: `.loopwright/tracker/lib/marker.mjs`, `.loopwright/tests/tracker/mirror-ref.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/mirror-ref.test.mjs`, then the full suite.

### Step 5: a mirror's number is refused from the folder, with no call to GitHub (A4, A7)
- **Test first**: in `mirror-ref.test.mjs`, a table `COMMANDS` of one argv for every command that takes a reference, with `42` as the reference: `show`, `text`, `write` and `comment` (with `bodyFile`), `block --reason`, `add-task --title --body-file`, `finish --pr 5`, `trailer --base main`, `pr --url --state`, `reconcile`, `start`, `renew`, `release`. A guard test reads `readdirSync` of `tracker/commands` and fails when a command with a `ref`/`rfc` positional (from its exported `spec.positionals`) is missing from the table, so a new command cannot skip the check. Build `ghCtx({})` (no routes: any call throws), `writeRfc(ctx.root, …)`, `addTask(ctx.root, …)`, `setMirror(ctx.root, slug, 's-3c4d', { issue: '42', issues: 'o/r' })`; run each with `main`; expect `{ code: 1, out: '#42 mirrors s-3c4d. Use s-3c4d.' }` and `calls` equal `[]`. Also: the RFC's own number gives `#41 mirrors t-1. Use t-1.`; `#42` and `042` (`parseRef` strips them) give the same; `s-3c4d` itself is not refused by this check (only reaches the adapter; use `show` on a tracker that the fake cannot serve, so just assert the refusal text is absent). A7: `setMirror(..., { issue: '42', issues: 'other/x' })` → exit 1, message contains both `other/x` and `o/r` and `s-3c4d`, no calls. Expected failure: the commands reach the fake `gh` and throw `unexpected gh call`.
- **Then**: in `rfc-folder.mjs` nothing more. In `command.mjs`, after `target = …` (`:57`), when `byRef && target.tracker === 'github'`: `const hit = findByIssue(ctx.root, target.ref, …)`; `repo` is `repoName(ctx)` (`lib/repo.mjs:5`, git only), asked only when the folder exists (so a checkout with no RFC folder and no `origin` is not newly refused). When `hit` and (`hit.issues` is null or equals the repo): `throw mirrorRefusal(target.ref, hit.ref)`. When `hit.issues` differs: `throw new TrackerError(\`#${n} is recorded for ${hit.ref} in ${hit.issues}, but this checkout's origin is ${repo}, so the number means something else here. Use ${hit.ref}.\`, 1)`. Put this before `check(...)` (`:61`) so no later step can reach GitHub.
- **Files**: `.loopwright/tracker/lib/command.mjs`, `.loopwright/tests/tracker/mirror-ref.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker`, then the full suite.

### Step 6: the same refusal by the marker, with nothing written (A5)
- **Test first**: in `mirror-ref.test.mjs`, the same `COMMANDS` table, with no folder in `ctx.root`; routes `'GET issues/42'` answering `issue(42, { body: \`text\n\n${markerLine('s-3c4d')}\`, author_association: 'OWNER' })` (also `MEMBER` and `COLLABORATOR` with `it.each`); expect `{ code: 1, out: '#42 mirrors s-3c4d. Use s-3c4d.' }` and `writes()` equal `[]`. A6 at command level: with `author_association: 'NONE'` (and `CONTRIBUTOR`), `comment 42` goes on to `POST issues/42/comments` (ordinary issue). `comment` and `block` are in the table, each with exactly one call, the `GET issues/42`. `finish --pr 5` needs no pull route: the guard has to run first. Expected failure: `comment`/`block` post, others throw `unexpected gh call`.
- **Then**: in `github-read.mjs` `getIssue` (`:18`), after the pull-request check, `const ref = markerOf(issue); if (ref) throw mirrorRefusal(issue.number, ref)` (`String(issue.number)`). In `github.mjs` add `const read = (fn) => async (ref, ...rest) => { await getIssue(gh, ref); return fn(ref, ...rest); }` and wrap `comment` (`:84`), `block` (`:85`), `trailer` (`:86`), and `start`, `renew`, `release`, `pr` (`:89`); those already reading (`show`, `text`, `write`, `addTask`, `reconcile`) are covered by `getIssue` itself, with no second GET. In `finish` (`:43`) read the issue before `readPull` so the guard comes first; this only moves the GET.
- Then fix the tests that now see one more `GET issues/N`, or the GET in another place, and nothing more: `comment.test.mjs` (add `'GET issues/7': ok(issue(7))` to every route table and the `GET` to the expected `sent(calls)` lists, `:19-50`), and whichever of `finish.test.mjs`, `trailer*`/`cli.test.mjs`, `flow.test.mjs`, `hardening.test.mjs` the full run names. A test that is changed keeps its assertions; it only gains the read.
- **Files**: `.loopwright/tracker/lib/marker.mjs` (no change), `.loopwright/tracker/adapters/github-read.mjs`, `.loopwright/tracker/adapters/github.mjs`, `.loopwright/tests/tracker/mirror-ref.test.mjs`, `.loopwright/tests/tracker/comment.test.mjs`, and the tests the run names
- **Verify**: `cd .loopwright && npx vitest run`, then `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs` (no baseline, threshold or policy change; coverage of `marker.mjs` and the new branches comes from the tests above).
