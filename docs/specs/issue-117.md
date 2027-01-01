# 117: Every GitHub call names the repository of origin

RFC: #116 · Branch: task/117-repo-of-origin · Base: feat/rfc-116-issues-and-board

## Spec

In a clone of a fork, `gh` fills `{owner}/{repo}` in, and resolves a bare `gh pr ...`, by its own rule: `GH_REPO`, then the default from `gh repo set-default` (`remote.<name>.gh-resolved`), then an `upstream` remote before `origin`. So today the loop can post to the original project. This task makes every call name the repository of `origin` (or, for the local gate, of the remote that was pushed to), read from the git config with no network.

One helper in `.loopwright/scripts/lib/repo.mjs` reads `owner/name` from a remote's URL (it exists today only as `repoName` in `.loopwright/tracker/lib/repo.mjs:4`, which tracker code already uses and which keeps its exit-2 error for the board path). `ghClient` (`.loopwright/tracker/lib/gh.mjs:41`) builds `repos/<owner>/<name>/...` from it; `local-gate.mjs:88` and `setup.sh` do the same. `tracker which` prints `repository: <owner>/<repo>` as line 2 and refuses (exit 1) when a bare `gh` here would not mean `origin`. The three skills name the repository in each `gh` call, with the value `which` printed, and a new test keeps them that way. Nothing under `scripts/` may import from `loop/` or `tracker/`, or name an agent, persona or skill (`.loopwright/tests/engine-boundary.test.mjs:25`), so the helper and its comments avoid those words.

Decisions the plan takes (flagged in the hand-off): `which` in a clone with no usable `origin` exits 3 with the same "how to add one" message as A5 (A4 is silent on it); a bare `gh` "means origin" when `GH_REPO` is unset or equal to it, and the default repo (an explicit `gh-resolved` value of the form `owner/repo`, else the remote marked `base`, else gh's order `upstream`, `github`, `origin`, then the rest) is `origin`; the hints that `setup.sh` prints (`gh variable set ...`, `gh secret set ...`) also get `--repo`.

### Acceptance criteria
- [ ] **A1** Run each tracker command that calls GitHub → every call, read or write, goes to the repository of `origin`
      Check: `ghCtx` in `.loopwright/tests/tracker/fake-gh.mjs` fails on any path that is not under `repos/o/r/`, and the whole tracker suite passes with it
- [ ] **A2** Run the local gate on a push → the commit status is posted to the repository of the remote that was pushed to, on the first try and on the retry
      Check: a test in `local-gate.test.mjs` reads both recorded `gh` calls
- [ ] **A3** Run `setup.sh` → every `gh` call, labels and branch protection included, names the repository of `origin`
      Check: a test in `setup.test.mjs` runs it with a fake `gh` that records its arguments
- [ ] **A4** Run `tracker which` → exit 1, with the exact line that fixes it. With `origin` as the default, or as the only remote, and no `GH_REPO` → exit 0, and the second line is `repository: <owner>/<repo>`
      Check: tests in `which.test.mjs`, one for each of these clones
- [ ] **A5** Run a tracker command that needs GitHub in a clone with no usable `origin` → exit 3, with a message that says how to add one
      Check: the test in `hardening.test.mjs` that covers this today, adapted
- [ ] **A6** Read `/execute-issue` → `gh pr create`, both `gh pr list` and `gh repo view` name the repository
      Check: a new test, `.loopwright/tests/skills-repository.test.mjs`, reads the skill
- [ ] **A7** Read `/babysit-pr` → `gh pr view`, `gh pr checks`, `gh pr ready` and `gh pr edit`, and each `gh api`, name the repository
      Check: the same test
- [ ] **A8** Read `/onboard` → `which` comes before its first `gh`, and `gh pr create`, `gh pr list` and `gh repo view` name the repository
      Check: the same test
- [ ] **A9** Add a bare `gh` call of any of those kinds to a skill, or `{owner}/{repo}` anywhere in `.loopwright/`, `.claude/` or `setup.sh` outside the tests → the suite fails
      Check: the same test is fed a sample of each command without the repository, and searches those folders
- [ ] **A10** Read the release note → it says `fix:` and has a `breaking:` line that tells whoever works on the issues of upstream what changed
      Check: `release-notes.test.mjs` passes, and the line is read

(The task also says A1 to A4 hold in a clone with `origin` and `upstream` where `upstream` is gh's default, and again with `GH_REPO` set to another repository: each test below uses that clone.)

### Out of scope
- The new settings, mirroring and anything else of RFC #116; a setting to work on the issues of upstream.
- `.loopwright/scripts/sticky-comment.mjs` (already takes `repos/${repo}` from CI), `.loopwright/loop/lib/audit/rfc.mjs:46` and `.loopwright/tests/loop/audit-rfc.test.mjs:22` (a printed hint containing `{owner}/{repo}` in `loop/` — see Step 6, it must change for A9 to hold).
- The agentask adapter keeps `repoName`'s exit-2 error; only `ghClient` turns a missing origin into exit 3.
- `.loopwright/baseline.json`, lockfiles: untouched.

## Implementation plan

Verify command for every step unless it says more: `cd .loopwright && npx vitest run` (after `npm ci --prefix .loopwright`). Before the last step's PR: `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`. Lint: `eslint . --format json --ignore-pattern '.loopwright/**'` (`node .loopwright/scripts/run-report.mjs lint`).

### Step 1: The shared helper, `repoOf`
- **Test first**: `.loopwright/tests/scripts-repo.test.mjs` (new): `parseRepo` gives `owner/name` for the https, ssh, scp and trailing-slash forms listed in `.loopwright/tests/tracker/repo.test.mjs:7-13` and `null` for `''`, `'not a url'`, `'git@host:onlyone'`, `'https://x/a b/c'`; `repoOf(exec, 'upstream')` calls `exec('git', ['remote', 'get-url', 'upstream'])` and returns the parsed value; when git fails (status 128) and the remote is itself a URL (git passes the URL to a pre-push hook that pushes to one), it parses the URL; else `null`. Fails first: the module does not exist.
- **Then**: `.loopwright/scripts/lib/repo.mjs` exporting `parseRepo(url)` and `repoOf(exec, remote)` (`exec(file, args)` → `{status, stdout}`; no network, no `tracker`/`loop` import, no forbidden words). Move the body of `repoName` (`.loopwright/tracker/lib/repo.mjs:4-9`) onto it: `repoName(ctx)` = `repoOf((file, args) => ctx.exec(file, args, { cwd: ctx.root }), 'origin')` or the same `TrackerError` (exit 2, `git remote add origin`). Keep the error text: `tracker/repo.test.mjs` (including "asks git in the root", `:26`) must pass unchanged.
- **Files**: `.loopwright/scripts/lib/repo.mjs`, `.loopwright/tracker/lib/repo.mjs`, `.loopwright/tests/scripts-repo.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/scripts-repo.test.mjs tests/tracker/repo.test.mjs tests/engine-boundary.test.mjs`, then the full suite.

### Step 2: `ghClient` names the repository of `origin` (A1, A5)
- **Test first**:
  1. New `.loopwright/tests/tracker/fake-git.mjs`: `gitExec({ remotes = { origin: 'https://github.com/o/r.git' }, config = {} })` → an `exec(file, args)` answering `git remote get-url <name>`, `git remote` (names) and `git config --get-regexp ^remote\..*\.gh-resolved$` (lines `remote.<name>.gh-resolved <value>`), and exiting 128 for an unknown remote.
  2. `.loopwright/tests/tracker/fake-gh.mjs:11-24` (`ghCtx`): `git` calls go to `gitExec` (not recorded in `calls`); a `gh api` path must start with `repos/o/r` or the fake throws `gh call outside repos/o/r/: <path>`; the route key strips `repos/o/r` instead of `repos/{owner}/{repo}` (`:15`); options accept `remotes`/`config` for the fork clone (`origin` → `o/r`, `upstream` → `x/y`, `gh-resolved` on upstream) and `env: { GH_REPO: 'x/y' }`. Fix the comment at `:10`.
  3. `.loopwright/tests/tracker/hardening.test.mjs:65-71`: replace the stderr case with a clone whose `remotes` is `{}`: `main(['show', '7'], ...)` → `code` 3, `out` matches `/no GitHub remote/` and `/git remote add origin/`, not `/connection/`. Add one test that in the fork clone (and again with `GH_REPO` set) `show 7` records `gh api repos/o/r/issues/7` and nothing else.
  Fails first: `ghClient` still sends `repos/{owner}/{repo}/...`, so `ghCtx` throws on every tracker test that reaches GitHub.
- **Then**: in `call` (`.loopwright/tracker/lib/gh.mjs:42-46`) resolve `const repo = repoOf(...)` lazily, inside the async path (`repoOf` with `ctx.exec('git', ..., { cwd: ctx.root })`, as in step 1), throw `refused(3, NO_REMOTE)` when it is `null`, and build `repos/${repo}/${path}`. Drop the `unable to expand placeholder` branch of `failure` (`:28`) and reword `NO_REMOTE` (`:9`) only if the adapted test needs it (it already says `git remote add origin <url>`). `serve` in `fake-pulls.mjs:24-28` sends only `gh` to the fake and `git` to the board's real repo (`board-ctx.mjs:29-30` adds `origin` `o/r`): check it still holds.
- **Files**: `.loopwright/tracker/lib/gh.mjs`, `.loopwright/tests/tracker/fake-gh.mjs`, `.loopwright/tests/tracker/fake-git.mjs`, `.loopwright/tests/tracker/hardening.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker tests/skills-tracker.test.mjs`, then the full suite. Fix any other tracker test that built its own `gh` (grep `'gh'` in `.loopwright/tests/tracker`) instead of loosening `ghCtx`.

### Step 3: `tracker which` prints the repository and refuses a bare `gh` that is not origin (A4)
- **Test first**: in `.loopwright/tests/tracker/which.test.mjs` (contexts via `fake-git.mjs`; existing tests get `origin` `o/r` through a small `withGit` helper so their `out` becomes `tracker: github (base default)\nrepository: o/r`; update the exact-string expectations at `:19`, `:20`, `:31-33`, `:56`, `:65` and the hint tests, which keep the hint after a blank line, after line 2):
  - clone 1, `origin` is the default (`upstream` and `origin`, `remote.origin.gh-resolved` = `base`), no `GH_REPO` → code 0, line 2 `repository: o/r`.
  - clone 2, `origin` the only remote → code 0, line 2 `repository: o/r`.
  - refusals, each code 1 with line 2 `repository: o/r` and the fix line: `upstream` and `origin` with `remote.upstream.gh-resolved` = `base` (and the same with none set) → `gh repo set-default o/r`; `GH_REPO` = `x/y` → `unset GH_REPO`; both → both lines; `remote.origin.gh-resolved` = `x/y` → `gh repo set-default o/r`. `GH_REPO` = `o/r` → code 0.
  - `--tracker agentask` keeps line 2 (whatever the tracker); no origin → code 3 with the "git remote add origin" message.
  Fails first: `which` prints one line.
- **Then**: `.loopwright/tracker/lib/repo.mjs` gains `bareGhRepo(ctx)` (returns what a bare `gh` means, from `ctx.env.GH_REPO` then the `gh-resolved` config then gh's remote order; git only) and `which.mjs:36-42` composes `tracker:` line, `repository:` line, the fix lines, and the hint. Update the summary/usage only if the help text lists the output. `repoName` throwing in `which` becomes exit 3 (catch the `TrackerError`, re-emit code 3).
- **Files**: `.loopwright/tracker/lib/repo.mjs`, `.loopwright/tracker/commands/which.mjs`, `.loopwright/tests/tracker/which.test.mjs`, `.loopwright/tests/tracker/repo.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/tracker/which.test.mjs tests/tracker/repo.test.mjs`, then the full suite.

### Step 4: The local gate posts to the remote that was pushed to (A2)
- **Test first**: in `.loopwright/tests/local-gate.test.mjs`: `fakeRun` (`:30-47`) answers `git remote get-url <name>` from a `remotes` option (default `origin` → `https://github.com/o/r.git`, `upstream` → `https://github.com/x/y.git`). New test: `localGate({ prePush: true, remote: 'origin', ..., gh: [1, 0] })` → `published()` has two calls and both contain `repos/o/r/statuses/${HEAD}` and neither `{owner}`; with `remote: 'upstream'` both contain `repos/x/y/statuses/`. A test for a remote that git cannot resolve: exits 0 on a push with the "not published" message naming the remote, exit 2 by hand, and no `gh` call. Adjust `:91-98` only if its expectations change. Fails first: the calls carry `repos/{owner}/{repo}`.
- **Then**: `publish` (`.loopwright/scripts/local-gate.mjs:88-102`) computes `repoOf(run, remote)` once, before `post`, returns a problem string when `null`, and uses `repos/${repo}/statuses/${sha}` for the first try and the retry. Import from `./lib/repo.mjs`.
- **Files**: `.loopwright/scripts/local-gate.mjs`, `.loopwright/tests/local-gate.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/local-gate.test.mjs tests/pre-push.test.mjs tests/engine-boundary.test.mjs`, then the full suite.

### Step 5: `setup.sh` names the repository in every `gh` call (A3)
- **Test first**: in `.loopwright/tests/setup.test.mjs`: the fake `gh` (`:8-17`) appends `"$*"` to `$OUT/gh-calls` on every call, before its `case`, and stops matching on `nameWithOwner`; the test repo gets `origin` = `git@github.com:owner/repo.git` and an `upstream` = `git@github.com:up/stream.git`, with `GH_REPO=up/stream` in the env. New test: for the review-on path and the branch-protection path, every recorded call except `auth status` contains `--repo owner/repo` or `repos/owner/repo/` (or `repo view owner/repo`), so the labels, `variable list`, `secret list`, `repo view` and the protection `api` are all covered, and none contains `up/stream`. A test for a clone with no `origin`: exit 1 and a message naming `git remote add origin`. The hint lines at `:69` become `gh variable set CLAUDE_REVIEW --repo owner/repo --body on`. Fails first: the recorded calls are bare.
- **Then**: `setup.sh:10` becomes `REPO=$(node --input-type=module -e "import { repoOf } from './.loopwright/scripts/lib/repo.mjs'; ...")` using `repoOf` on `origin` (empty → echo the add-origin instruction, exit 1), after the `gh auth status` line; `gh label list|edit|create` (`:16-20`), `gh variable list` (`:42`), `gh secret list` (`:48`) take `--repo "$REPO"`; `:63` becomes `gh repo view "$REPO" --json defaultBranchRef -q ...`; the printed hints (`:50`, `:56-57`) carry `--repo ${REPO}`. The `gh api` at `:67` already uses `${REPO}`.
- **Files**: `setup.sh`, `.loopwright/tests/setup.test.mjs`
- **Verify**: `cd .loopwright && npx vitest run tests/setup.test.mjs`, `bash .loopwright/tests/installer.test.sh`, `bash .loopwright/tests/installer-no-gate.test.sh` (fix any grep on the old hints), then the full suite.

### Step 6: The skills name the repository, and a test keeps them so (A6, A7, A8, A9)
- **Test first**: new `.loopwright/tests/skills-repository.test.mjs`, using `read`, `SKILLS`, `ROOT` from `.loopwright/tests/skills-support.mjs`:
  - one exported `BARE` matcher for a `gh` call that does not name the repository: `gh pr (create|list|view|checks|ready|edit)` without `--repo`/`-R`, `gh repo view` with no `owner/repo` argument (`gh repo view --json ...` is bare), `gh api` whose path is not `repos/<owner>/<repo>/...` (the placeholder form `{owner}/{repo}` counts as bare). Lines are joined across `\` continuations as `rawCalls` does in `skills-support.mjs:17`.
  - `it.each` of samples per kind, each failing `BARE` without the repository and passing with `--repo <owner>/<repo>` (A9's "fed a sample of each command without the repository").
  - `/execute-issue`: no bare call, and at least one each of `gh pr create`, `gh pr list` (both calls, `:80` and `:139`) and `gh repo view` is present with the repository (A6). `/babysit-pr`: the same for `gh pr view`, `gh pr checks`, `gh pr ready`, `gh pr edit` and every `gh api` (A7). `/onboard`: the first `node .loopwright/tracker/cli.mjs which` comes before the first `gh`, and `gh pr create`, `gh pr list`, `gh repo view` name the repository (A8).
  - A scan of `.loopwright/` (without `node_modules`, `tests/`, `run/`, `reports/`), `.claude/` and `setup.sh` for `{owner}/{repo}`: none.
  Fails first: the skills carry bare calls and `{owner}/{repo}` (`babysit-pr/SKILL.md:40,42,77`); `loop/lib/audit/rfc.mjs:46` prints `repos/{owner}/{repo}`.
- **Then**: edit each skill so each call carries `<owner>/<repo>`, and say once near its `which` call that `<owner>/<repo>` is the value of the second line it prints: `.claude/skills/execute-issue/SKILL.md` (`:45` context, `:80`, `:126-128`, `:139`, `:326`), `.claude/skills/babysit-pr/SKILL.md` (`:14` context, `:29-31`, `:39-42`, `:77`, `:116`, `:150`), `.claude/skills/onboard/SKILL.md` (make `which` the first command, before `:19` `gh repo view` and `:62` `gh pr list`, `:176` `gh pr create`). Replace `repos/{owner}/{repo}` in `.loopwright/loop/lib/audit/rfc.mjs:46` with `repos/<owner>/<repo>` and the same in `.loopwright/tests/loop/audit-rfc.test.mjs:22`. Fix the exact lines the older skill tests read: `execute-skill`, `babysit-grill-skill`, `onboard-skill`, `onboard-skill-flow`, `skills-tracker` (`:43`, `:49` samples hold `{owner}/{repo}` on purpose: keep them in the test, since the scan skips `tests/`; `skills-tracker`'s `FORBIDDEN` must still let the named `gh api repos/<owner>/<repo>/pulls/3/files` through).
- **Files**: `.claude/skills/execute-issue/SKILL.md`, `.claude/skills/babysit-pr/SKILL.md`, `.claude/skills/onboard/SKILL.md`, `.loopwright/loop/lib/audit/rfc.mjs`, `.loopwright/tests/skills-repository.test.mjs`, `.loopwright/tests/loop/audit-rfc.test.mjs`, and the skill tests named above. `rfc.mjs` is in `loopwright-loop-lib`: keep that edit to the one printed string.
- **Verify**: `cd .loopwright && npx vitest run tests/skills-repository.test.mjs tests/execute-skill.test.mjs tests/babysit-grill-skill.test.mjs tests/onboard-skill.test.mjs tests/onboard-skill-flow.test.mjs tests/skills-tracker.test.mjs tests/loop/audit-rfc.test.mjs`, then the full suite.

### Step 7: The page and the release note (A10)
- **Test first**: none new for the page; for the note, `.loopwright/tests/release-notes.test.mjs` is the check, run before the file exists to see the suite as it stands (it passes with no note), then with it. If it does not already read every note in `.changeset`, it does (`release-notes.test.mjs:11`'s `checkNote`); confirm and add one assertion only if that is not so.
- **Then**: `docs/loopwright/tracker.md`: where `which` is described (`:22`, `:25`, `:28-32`), say it prints `repository: <owner>/<repo>` as a second line, whatever the tracker, with no network, and exits 1 with `gh repo set-default <owner>/<repo>` or `unset GH_REPO` when a bare `gh` would not mean `origin`; say exit 3 without a usable `origin`; say that every call goes to `origin`. New `.changeset/gh-names-origin.md`:
  ```
  ---
  "loopwright": minor
  ---

  fix: Every GitHub call now names the repository of origin.
  pt: Toda chamada ao GitHub agora nomeia o repositório da origin.
  breaking: In a fork, the loop now works on the fork, not on upstream; run `tracker which`.
  ```
  (first line at most 12 words after `fix:`; the `breaking:` line says what to do.)
- **Files**: `docs/loopwright/tracker.md`, `.changeset/gh-names-origin.md`
- **Verify**: `cd .loopwright && npx vitest run tests/release-notes.test.mjs tests/onboarding-doc.test.mjs`, the full suite, then `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs` green with no threshold, baseline or policy changed.
