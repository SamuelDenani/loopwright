# 122: Link an upstream issue, and print the line its PR needs

RFC: #116 · Branch: task/122-upstream-link · Base: feat/rfc-116-issues-and-board

## Spec

A person who works in a fork opens, or finds, an issue in the original project. Two things are built so that Loopwright can carry that link and nothing more: `tracker link <ref> --issue <owner/repo#N>` records the issue as `upstream` in `docs/rfcs/<slug>/index.json` (on a task, or on the RFC for all of its tasks), and `tracker trailer <ref> --base <branch> --repo <owner/repo>` prints the one line that the upstream PR needs, `Closes #N`. Without `--repo`, `trailer` is byte for byte what it is today: merging inside the fork must never close an issue of the original. Nothing is opened, commented on, closed or followed upstream.

The record is already there: #119 made `FIELDS.upstream` (`.loopwright/tracker/lib/rfc-folder.mjs:26`), kept by every save, and `setMirror` (`:137`) merges it into the RFC (`ref` null) or into a task. `findByCard` (`:68`) and `findByPiece` (`:71`) find the folder of a ref, and `missing` (`:150`) is the exit 1 for a checkout without it. Both commands need only that folder, not the board and not the mirror, so they also work with the board down. A plain GitHub issue has no folder, so on the GitHub adapter both say so (exit 1).

What is new is one file, `adapters/upstream.mjs`. It holds (1) `readUpstream`, the one call that may leave the repository of `origin`: it runs `gh api repos/<owner>/<repo>/issues/<N>` with nothing else (no `--method`, no `--input`), so it can only GET; it is not `ghClient`, which #117 pinned to `origin`; (2) `link(ctx, ref, { issue })`, which checks the issue is not `origin`'s (`repoName`, `lib/repo.mjs`), finds the folder, reads the issue (exit 1 if it is missing or a PR, exit 3 if `gh` cannot ask), and only then calls `setMirror`, so nothing is recorded on a refusal; (3) `upstreamLine(ctx, ref, repo)`, which takes the `upstream` of the task and then the one of the RFC (the first whose repository is `repo`, compared without case) and prints `Closes #N`, or exits 1 saying how to link it. `adapters/agentask.mjs` gets `link` and a `--repo` branch in `trailer` (`:61`); `adapters/github.mjs` gets the two refusals (`trailer` is `:91`). Two thin commands: new `commands/link.mjs`, and `commands/trailer.mjs` gains `repo`.

Decisions the plan takes:
- `link` is not `writes: true`: it writes `index.json`, never the board, so the queue is not replayed and a board that is down does not stop it.
- `--base` stays required on `trailer`: `--repo` ignores it ("whatever the base"), and the RFC's own example passes both.
- A shape error in `--issue` or `--repo` is exit 2 with the usage line (`check` of `defineCommand`); everything else in A2 and A4 is exit 1.
- The issue of `origin` is refused before any call, comparing without case; `trailer --repo <origin>` needs no rule of its own, because nothing is ever linked for `origin`, so it meets A4.
- `link` on the landing piece is refused by `setMirror` (no task entry), exit 1; not extended.
- `link` with a GitHub `read` wrapper refuses a mirror's marker the same way every other command does (`#42 mirrors s-3c4d`), so it joins `COMMANDS` and `BY_MARKER` in `mirror-ref.test.mjs`, which asserts that every command that takes a ref is in its table.
- No release note in this task: #123 is the last of the group and carries it (`.changeset/README.md`: one note per novelty, the last PR carries it).

### Acceptance criteria
- [ ] **A1** Link a task, and an RFC, to an issue of another repository → recorded in `index.json`, with one read and no write to GitHub
      Check: a test in `upstream.test.mjs` with `writes()` of the fake `gh` empty
- [ ] **A2** Link a PR, an issue that does not exist, an issue of `origin`, or something that is not `owner/repo#N` → refused, with nothing recorded
      Check: one test for each
- [ ] **A3** Ask for `trailer --repo` on a linked task, and on one whose RFC is linked → `Closes #N` alone, whatever the base
      Check: two tests, and one where both are linked
- [ ] **A4** Ask for `trailer --repo` with nothing linked for that repository → exit 1, saying how to link it
      Check: a test
- [ ] **A5** Ask for `trailer` without `--repo` on a linked task → exactly what it prints for a task that is not linked
      Check: a test
- [ ] **A6** Call `link` from a worker session → refused by the guard
      Check: a case in `worker-guard-cases.mjs`
- [ ] **A7** Read `tracker.md` → a short "Sending work upstream": what the person does, what Loopwright prints, that the branch is made from upstream's own without `.loopwright/` and `docs/rfcs/`, and that a closing keyword has no effect in a PR off the default branch
      Check: `doc.test.mjs`, which already asks the page for every command of the CLI

### Out of scope
- Opening, commenting on, closing or following anything in an upstream repository.
- Preparing the upstream branch.
- Reading the upstream issue again later, or its state, labels or title beyond the one read by `link`.
- The mirror itself (#120, #121), `settings.mjs`, `gh.mjs`, `rfc-folder.mjs` and `guard-bash.mjs`: they are used as they are. `link` stays off `TRACKER_OK`.
- A release note, and the skills (#123).

## Implementation plan

Every step leaves `cd .loopwright && npx vitest run` green. Every new test is run before its change and seen to fail for the reason named. All tests are in `.loopwright/tests/tracker/upstream.test.mjs` (new) unless said otherwise; folders are built as `folder()` does in `mirror-ref.test.mjs:72` (`ghCtx`, `writeRfc`, `addTask`), with `remotes` left at the default `origin` = `o/r`, and `afterEach(cleanup)`.

### Step 1: a fake `gh` that can answer another repository, and `readUpstream`
- **Test first**: in `upstream.test.mjs`, with a `ghCtx` whose routes hold `'GET repos/up/proj/issues/7': ok(issue(7, { title: 'Crash' }))`:
  (a) `readUpstream(ctx, 'up/proj#7')` resolves with the title, and `calls` is exactly one call whose `args` equal `['api', 'repos/up/proj/issues/7']` (no `--method`, no `--input`) and whose `method` is `GET`;
  (b) an answer `bad('gh: Not Found (HTTP 404)')` throws `TrackerError` code 1;
  (c) `ok({ ...issue(7), pull_request: {} })` throws code 1 naming it a pull request;
  (d) `absent()` (no `gh`) and `bad('HTTP 502')` throw code 3.
  Expected failure: `Cannot find module '../../tracker/adapters/upstream.mjs'`, and then `gh call outside repos/o/r/: repos/up/proj/issues/7` from the fake.
- **Then**: in `tests/tracker/fake-gh.mjs:19`, let a path outside `repos/o/r` be answered by the route under the full key `"<METHOD> <args[1]>"` (recorded in `calls` with `path` = `args[1]`), and still throw the same error when there is none, so a call that leaves `origin` without a route fails a test. Then write `adapters/upstream.mjs` with `UPSTREAM` (`/^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/`) and `readUpstream(ctx, spec)`: `ctx.exec('gh', ['api', 'repos/<repo>/issues/<N>'], { cwd: ctx.root })`; exit 3 on `result.error` or a status that is not a 404/410; exit 1 on 404/410 ("does not exist, or this login cannot see it"); exit 3 on something that is not a JSON object; exit 1 on `pull_request`. Returns `{ title }`.
- **Files**: `.loopwright/tracker/adapters/upstream.mjs`, `.loopwright/tests/tracker/fake-gh.mjs`, `.loopwright/tests/tracker/upstream.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/upstream.test.mjs tests/tracker` then `cd .loopwright && npx vitest run`

### Step 2: `tracker link` (A1, A2)
- **Test first**: through `main(['link', ...], ctx)`, in a folder with an RFC `t-1` and a task `s-3c4d`, routes as in step 1, and the board unreachable (the default `fetch` of `makeCtx` throws):
  - **A1, task**: `link s-3c4d --issue up/proj#7` → `code` 0; the task entry of `index.json` has `upstream: 'up/proj#7'`; `calls` is that one GET; `writes()` is `[]`.
  - **A1, RFC**: `link t-1 --issue up/proj#7` → `index.upstream` is set, the tasks are unchanged, same `calls` and `writes()`.
  - **A2, a PR**: the route answers with `pull_request` → code 1; `index.json` is byte for byte what it was before.
  - **A2, missing**: the route answers `bad('... (HTTP 404)')` → code 1, file unchanged.
  - **A2, `origin`**: `--issue o/r#7` (and `O/R#7`) → code 1 naming `origin`, `calls` is `[]`, file unchanged.
  - **A2, not `owner/repo#N`**: `up/proj`, `#7`, `up/proj#x`, `up/proj#0`, `https://github.com/up/proj/issues/7` → code 2 with `Usage: tracker link`, `calls` is `[]`, file unchanged (`it.each`).
  - An unknown ref `s-zzzz` → code 1 with the words of `missing`, `calls` is `[]`.
  - Plain GitHub: `link 5 --issue up/proj#7` with `'GET issues/5': ok(issue(5))` → code 1 saying that a plain GitHub issue has no RFC folder, and `writes()` is `[]`.
  - In `mirror-ref.test.mjs`: add `link` to `COMMANDS` (`:56`, `['link', n, '--issue', 'up/proj#7']`) and to `BY_MARKER` (`:129`). Its first test, "has every command that takes a reference in the table", fails at once when `link.mjs` exists, and the marker loop proves `link 42` is refused as a mirror with nothing written.
  Expected failure: `unknown command "link"` (exit 2).
- **Then**: in `upstream.mjs` add `link(ctx, ref, { issue })` (order: origin refusal, folder lookup by `findByCard` then `findByPiece`, else `missing(ref)`, then `readUpstream`, then `setMirror(ctx.root, slug, card ? null : ref, { upstream: issue })`; prints `linked <ref> to <issue>: <title>`) and `plainIssue(ref)`, the exit 1 for a plain issue. `agentask.mjs`: `link: async (ref, input) => link(ctx, ref, input)` in `methods`. `github.mjs`: `link: read(async (ref) => { throw plainIssue(ref); })`. New `commands/link.mjs` with `defineCommand({ name: 'link', summary, positionals: ['ref'], options: { issue: { required: true } }, check, act })`, where `check` refuses a value that `UPSTREAM` does not match.
- **Files**: `.loopwright/tracker/commands/link.mjs`, `.loopwright/tracker/adapters/upstream.mjs`, `.loopwright/tracker/adapters/agentask.mjs`, `.loopwright/tracker/adapters/github.mjs`, `.loopwright/tests/tracker/upstream.test.mjs`, `.loopwright/tests/tracker/mirror-ref.test.mjs`, `docs/loopwright/tracker.md`, `.loopwright/tests/tracker/doc.test.mjs`
- **Also in this step** (so that the suite stays green): `doc.test.mjs` "name every command that the CLI lists" (`:84`) fails for `link` the moment `link.mjs` exists. Add to `tracker.md` the heading `## Sending work upstream` with one sentence and the `link <task-1> --issue up/proj#7` line in a `bash` block, and the fake `gh` route of step 5 in `follow()`. Step 5 finishes the section.
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/upstream.test.mjs tests/tracker/mirror-ref.test.mjs tests/tracker/doc.test.mjs` then `cd .loopwright && npx vitest run`

### Step 3: `trailer --repo` (A3, A4, A5)
- **Test first**: a folder with `t-1` and `s-3c4d`, `link` done by `setMirror(ctx.root, slug, ref, { upstream })` directly, no gh routes needed:
  - **A3, task**: `s-3c4d` linked `up/proj#7` → `trailer s-3c4d --base main --repo up/proj` is `{ code: 0, out: 'Closes #7' }`, and the same for `--base dev` and `--base anything` (`it.each`).
  - **A3, RFC**: only `t-1` linked `up/proj#9` → `trailer s-3c4d --base dev --repo up/proj` is `Closes #9`.
  - **A3, both**: task `up/proj#7`, RFC `up/proj#9` → `Closes #7`. And a task linked to `other/x#3` with the RFC linked `up/proj#9` → `Closes #9` (the first that matches the repository).
  - **A3, the RFC's own ref**: `trailer t-1 --base dev --repo up/proj` → `Closes #9`.
  - **A4**: nothing linked → code 1, and `out` contains `tracker link s-3c4d --issue up/proj#`; linked only for `other/x` → the same; `--repo o/r` (origin) on a folder with a link for `up/proj` → the same. Plain GitHub `trailer 5 --base main --repo up/proj` → code 1 (no folder), `writes()` is `[]`. `--repo up` and `--repo up/proj#7` → code 2 with `Usage: tracker trailer`.
  - **A5**: for `s-3c4d`, `trailer s-3c4d --base main` before the link and after it are `{ code: 0, out: 'Loopwright-Task: agentask:s-3c4d' }`, equal to each other, and `out` never contains `7` or `up/proj`; `calls` is `[]`.
  Expected failure: `trailer: unknown option '--repo'` (exit 2), and for A5 the test is already green (it guards the refactor: say so in the commit).
- **Then**: in `upstream.mjs` add `upstreamLine(ctx, ref, repo)`: find the folder (`findByCard`, else `findByPiece`, else `missing(ref)`), take `[task?.upstream, index.upstream]`, keep the first whose repository (before `#`) equals `repo` without case, print `Closes #<N>`, else exit 1 `<ref> has no upstream issue in <repo>. Link it first: tracker link <ref> --issue <repo>#<number>`. `agentask.mjs:61`: `trailer: async (ref, { repo }) => (repo ? upstreamLine(ctx, ref, repo) : \`Loopwright-Task: agentask:${ref}\`)`. `github.mjs:91`: with `repo` set, throw `plainIssue(ref)`, otherwise the line it prints today. `commands/trailer.mjs`: `options: { base: { required: true }, repo: {} }` and a `check` that refuses a `repo` that is not `/^[\w.-]+\/[\w.-]+$/`.
- **Files**: `.loopwright/tracker/commands/trailer.mjs`, `.loopwright/tracker/adapters/upstream.mjs`, `.loopwright/tracker/adapters/agentask.mjs`, `.loopwright/tracker/adapters/github.mjs`, `.loopwright/tests/tracker/upstream.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/upstream.test.mjs` then `cd .loopwright && npx vitest run`

### Step 4: the guard refuses `link` (A6)
- **Test first**: in `.loopwright/tests/loop/worker-guard-cases.mjs`, in `REFUSED_COMMANDS` after `the tracker CLI: comment` (`:79`), add `['the tracker CLI: link', \`node ${TRACKER} link s-3c4d --issue up/proj#7\`]`. It is read by `worker-guard-rules.test.mjs`. This case is green at once, because `TRACKER_OK` (`.loopwright/loop/lib/worker/guard-bash.mjs:15`) already leaves `link` out, so it cannot be seen failing from the source as it is. Prove it once by hand, and leave nothing behind: add `'link'` to `TRACKER_OK`, run the test and see the case fail, then `git checkout` that file. Do not commit the guard change.
- **Then**: nothing in `guard-bash.mjs`. Only the case is added.
- **Files**: `.loopwright/tests/loop/worker-guard-cases.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/loop/worker-guard-rules.test.mjs` then `cd .loopwright && npx vitest run`

### Step 5: "Sending work upstream" in `tracker.md` (A7)
- **Test first**: in `doc.test.mjs`:
  - The `follow()` route is already there from step 2, and `--repo` from step 3, so the second page line runs with exit 0 once it is written.
  - A new `describe('Sending work upstream')`: the page has a `## Sending work upstream` heading; its section (up to the next `## `) is at most 16 lines and has no em dash; it contains the output of the `trailer ... --repo up/proj` line taken from `follow()` (that is, `Closes #7`), so the prose cannot drift from the code; it contains `without \`.loopwright/\` and \`docs/rfcs/\`` and `upstream's own`; and it matches `/closing keyword[^.]*default branch/i`. The existing "fewer than 150 lines" test (page is 123 lines now) keeps the section short.
  Expected failure: the section has no `trailer ... --repo` output (the `Closes #7` lookup finds no such line), and none of the three phrases.
- **Then**: complete, in `docs/loopwright/tracker.md`, the section that step 2 began, placed after "One RFC, from nothing to a finished task" and before "When the board is down", a section of about a dozen lines: what the person does (opens or finds the issue upstream, runs `link`, then `trailer ... --repo`, opens the PR by hand from a branch made from upstream's own, without `.loopwright/` and `docs/rfcs/`); what Loopwright prints (`Closes #7`, the short form, and that `trailer` without `--repo` never mentions the issue, so merging in the fork closes nothing upstream); that `link` reads the issue once and never writes there; that a closing keyword has no effect in a PR off the default branch, so the maintainer closes the issue. The `bash` block gets its second line: after `link <task-1> --issue up/proj#7`, `trailer <task-1> --base dev --repo up/proj` (the `tracker` prefix of the other lines). No link to a page that does not exist; no em dash.
- **Files**: `docs/loopwright/tracker.md`, `.loopwright/tests/tracker/doc.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/doc.test.mjs` then `cd .loopwright && npx vitest run`

### Last: the whole gate
- **Verify**: `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`. No baseline, threshold or policy is touched. The new code is covered by the tests above; if coverage drops, add the test for the uncovered branch, never a coverage exclusion.
