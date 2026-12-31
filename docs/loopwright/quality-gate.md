# Quality gate

A CI gate designed for agentic development: it blocks the merge, explains
exactly what is wrong in the PR comment, and gives an agent enough structured
detail to fix it and push again without a human in the loop.

## The one rule

**`.loopwright/scripts/quality-gate.mjs` is the only step allowed to fail the build.**

Everything upstream — `tsc`, `eslint`, the test runner, `npm audit`, `jscpd` — runs
non-blocking and just writes reports to `.loopwright/reports/`. That way a
failing test still produces a complete picture instead of aborting the
workflow half-way, and the agent always gets one authoritative verdict to
work against.

```
node .loopwright/scripts/run-report.mjs --all
  ├─ typecheck (tsc)      ─┐
  ├─ lint (eslint/biome)   │
  ├─ tests (runner)        ├─ each adapter exits 0, writes .loopwright/reports/*.json
  ├─ audit (npm audit)     │
  └─ duplication (jscpd)  ─┘
       │
       ▼
node .loopwright/scripts/quality-gate.mjs
  └─► .loopwright/reports/quality-gate.{json,md} + exit 0|1
       └─ sticky comment + step summary + artifacts
```

## Running it locally

```bash
node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs
# collect everything, then gate (same as CI)

node .loopwright/scripts/run-report.mjs --all
# just refresh the reports

node .loopwright/scripts/quality-gate.mjs
# just re-score the existing reports (fast)

node .loopwright/scripts/quality-gate.mjs --update-baseline
# record the current state as the new baseline
```

Exit codes: `0` pass (warnings allowed), `1` blocked, `2` could not run.

## Where the verdict comes from

Every push gets a verdict, from a clone that has the [hooks on](#once-per-clone).
Which machine computes it is a separate choice, because Actions minutes are free
on a public repo and metered on a private one.

| | CI verdict | Local verdict |
|---|---|---|
| Shows on GitHub as | the `Quality gate` check | the `Quality gate (local)` commit status |
| Runs | every push on a public repo; on the `run-gate` label on a private one | every `git push`, from `.githooks/pre-push` |
| Scores | the PR merged into its base, on a clean runner | the pushed commit, on the machine that pushed it |
| Costs | Actions minutes | the time the push takes |

Two settings in `.loopwright/config.json` decide how they combine:

```json
"verdict": { "local": true, "ci": "default-branch" }
```

- `local`: whether a push scores the commit first. A red commit still goes out,
  with a red status, the way it does with CI. A push that would leave with **no**
  verdict is refused, and the message says what to do: the engine is not
  installed, the working tree has loose files, or the commit pushed is not the
  one checked out. `node .loopwright/scripts/local-gate.mjs` does the same by
  hand for the current commit.
- `ci`: which PRs also need the CI verdict before they merge.
  - `default-branch`: the PRs that target the default branch.
  - `on-request`: only the PRs somebody labels `run-gate`.

`default-branch` is the default because everything else is built on that branch,
and because it is a fact about the PR and not an opinion about it: nobody, least
of all the agent that wrote the diff, gets to decide that a change is too small
for CI. An RFC reaches it once, through its feature branch, so its task PRs cost
no minutes. `/babysit-pr` asks for the run last, when nothing else is pending.

Re-run `./setup.sh` after changing `ci`: it sets which of the two verdicts the
default branch requires. A config without a `verdict` section keeps pushes as
they were.

### Once per clone

```bash
npm ci --prefix .loopwright
```

It installs the engine and turns the hooks on, by setting `core.hooksPath` to
`.githooks`. Git does not clone that setting, and does not let a repo set it by
itself. So **a clone where nobody ran this pushes with no verdict and no
warning**, and so does one installed with `--ignore-scripts`. The missing verdict
on the PR is then the only signal. To check a clone, run
`git config core.hooksPath`.

Hooks the project already has, from husky or in `.git/hooks`, are left alone.
The install then says that the loopwright hooks are not active. To chain them,
call them from yours:

```bash
.githooks/pre-commit       # in your pre-commit
.githooks/pre-push "$@"    # in your pre-push
```

### No verdict is not a green one

- A PR nobody scored shows no `Quality gate`, and branch protection waits for it.
  Add the `run-gate` label to get one.
- GitHub counts a skipped job as a passing check. The workflow
  therefore gives a skipped job another name. It shows up as a long one that
  starts with `'Gate not requested, add the run-gate label'`, and it satisfies
  nothing.
- Publishing needs `gh` with permission to write commit statuses, which some
  cloud sandboxes do not give. The push then goes out without a verdict and says
  so. Run `local-gate.mjs` from another machine, or add the label.
- When the Actions quota is gone, a `run-gate` job fails before its first step.
  The local verdict is what is left. An admin can merge on it, or set `ci` to
  `on-request` until the quota is back.
- GitHub Free has no branch protection on private repos. There the verdict is
  shown and not enforced, and `/babysit-pr` is what refuses to call a PR ready.

### What a local verdict is worth

Less than a CI one, and the two names exist so that nobody confuses them.

- **It is a claim, not evidence.** The machine that wrote the diff also scored
  it, with credentials that could post the status without running anything. P2
  still holds in form, since "done" is still a configured check; what weakens is
  the guarantee behind P4 that green was earned. That is why the default branch
  asks CI by default.
- **It can be skipped.** `git push --no-verify`, or a clone with its hooks off,
  leaves the commit without a verdict. That does not pass for green, but on an
  unprotected branch nothing except the reviewer notices.
- **It does not see the merge.** It scores the branch as pushed, not merged into
  its base, so two PRs that are green apart can still break together.
- **It depends on the machine.** Node version, a stale install and a local
  database are whatever that machine has.

### Turning it on in a repo that already has loopwright

`install.sh` never overwrites a workflow, a skill or a doc, and never edits
`config.json`. Re-running it brings the engine and the hook, which stays idle
until the config asks for it. For the rest, remove the old copies first, from a
clean branch, and read the diff to put back what you had changed in them. Coming
from v0.4.0, the steps in `docs/loopwright/onboarding.md` replace the agents, the
skills and the docs together, and are the ones to follow. They were run from
v0.4.0 and from no other version. From an older one, first bring it to v0.4.0
with the steps below, run with `LOOPWRIGHT_VERSION=0.4.0` in front of `bash`,
and then follow those.

```bash
rm .github/workflows/quality-gate.yml .github/workflows/claude-code-review.yml \
  setup.sh .claude/agents/reviewer.md \
  .claude/skills/babysit-pr/SKILL.md .claude/skills/execute-issue/SKILL.md \
  docs/loopwright/quality-gate.md docs/loopwright/loop-harness.md
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | bash
git diff
```

Then add the `verdict` section above to `.loopwright/config.json` and run
`./setup.sh`, which creates the label. Switch the workflow and the config in the
same PR: one without the other leaves pushes with no verdict, or with two. Any
other workflow that runs the same tests on every push still costs minutes.

The pushed commit is first uploaded to `refs/loopwright/gate`, because GitHub
refuses a status on a commit it does not have and a hook runs before the push.
The ref is overwritten each time and can be deleted at any moment.

## Which Node CI runs on

The version the project declares, from the first of these that names one:
`.nvmrc`, `.node-version`, then `volta.node`, `devEngines.runtime` or
`engines.node` in `package.json`. A project that declares none gets 22. A range
such as `>=20` gets the newest version on the runner that fits it; to pin one,
add a `.nvmrc`. The step `Choose the Node version` logs the choice.

The engine needs Node 20.11 or newer. When the project's version is older, the
job stops at `Check the Node version` and says which file asked for it.

A workflow installed before this existed runs on 22 whatever the project says.
`install.sh` does not overwrite it, so replace it from a clean branch, and read
the diff to put back what you had changed in it:

```bash
rm .github/workflows/quality-gate.yml
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | bash
git diff
```

## Tests under Bun

The `bun` adapter runs `bun test` with a JUnit report and an lcov file, and
reads Bun's stderr for what the report leaves out: the reason of each failure
and, before Bun 1.5, the test files that did not load.

The installer picks it when the `test` script of `package.json` runs
`bun test` and not vitest or jest, or, with neither of those installed, when
another script or a test file uses it. Bun as package manager alone does not
pick it.

| Metric | Under `bun test` |
|---|---|
| Failing tests and test files | measured |
| Line and function coverage | measured, over the files the tests load |
| Branch and statement coverage | **not measured**: a warning, never a number |

- A source file that no test imports is not in Bun's coverage at all, so adding
  one does not lower the number. If no line is measured at all, the collector
  fails, as with any run that leaves no coverage.
- Leave `coverageThreshold` out of `bunfig.toml`: the floors are the gate's, in
  `metrics`. Bun 1.5 exits non-zero when one is missed, and the gate reports that
  as a broken suite.
- Bun versions count covered lines differently. Declare yours in
  `package.json` (`"packageManager": "bun@1.3.14"`), so that CI and your machine
  measure the same thing.
- A custom `command` has to keep both reporters and their paths.

An existing install keeps its `config.json` and its workflow. Set
`collectors.tests` to `{ "adapter": "bun" }`, and add the two Bun steps of the
current `.github/workflows/quality-gate.yml` (`Set up Bun` and the `bun.lock`
branch of `Install host dependencies`). Then record the baseline again, and say
so in the PR.

## Baselines

`.loopwright/baseline.json` is the ratchet. It is committed, and every PR is scored
against it: the question is never "is this code good" but "does this PR make it
worse". That is what makes the gate adoptable on an existing codebase — you do
not have to fix the past to start protecting the present.

It records three things:

- **metric values** — coverage, duplication, complexity, lint counts, etc.
- **per-file shape** — code lines per file, and per-function length, complexity,
  nesting depth and parameter count
- **provenance** — the commit and timestamp it was taken from

Regenerate it deliberately, never to make a red build green:

```bash
node .loopwright/scripts/run-report.mjs --all
node .loopwright/scripts/quality-gate.mjs --update-baseline
git add .loopwright/baseline.json && git commit -m "chore: ratchet quality baseline"
```

The gate refuses to write a baseline from incomplete reports, so you cannot
accidentally record a "0 failures" state that just means the tests never ran.
Nor does it take one from a run with failing tests.

## How a verdict is reached

Two independent judgements, merged into the worst of the two.

### 1. Metric ratchet

Each metric in `.loopwright/config.json` declares:

| field          | meaning                                                        |
| -------------- | -------------------------------------------------------------- |
| `direction`    | `lower-better` or `higher-better`                              |
| `tolerance`    | drift allowed against the baseline before it counts             |
| `hardMax`/`hardMin` | absolute limits, independent of the baseline               |
| `onRegression` | `block` or `warn` when the baseline is breached                 |

Hard limits win over the ratchet: a coverage floor of 80% blocks at 79% even if
the baseline was recorded at 70%.

### 2. Shape limits, with grandfathering

Per-file and per-function limits (`limits` in the config) are checked against
the baseline **per file and per dimension**:

- code is **new** (no baseline entry) and over the hard limit → **block**
- code got **worse** than its baseline value → **block**
- code was already over the limit and did not get worse → **warn** (debt)

So a 400-line legacy file does not block anything, but adding a line to it does.
A renamed function counts as new code, which is the conservative reading: if you
rewrote it, it should meet the current limits.

## What is measured

**Correctness** — failing tests, failing suites, TypeScript errors, ESLint
errors. All `hardMax: 0`. The terminal and the PR comment name each failing
test, and each test file that did not load. A failing test blocks even in a
config that dropped both of its policies.

**Security** — `npm audit` over the whole dependency tree, with **no
production/dev split**: if an agent opened the PR, that PR has to be deployable,
and a gate with an exempt category cannot tell you whether it is. A dev-only CVE
is still a CVE somebody has to deal with — better now, in a PR that is already
open, than at deploy time.

Critical blocks; high warns. The two severities stay distinguishable that way —
if high blocked as well, the severity would carry no information about how
urgently the PR has to stop.

The escape valve is `audit.ignore` in `.loopwright/config.json`, because
otherwise an advisory with no upstream fix deadlocks the PR forever — and an
agent will keep retrying a fix that does not exist. Every entry must carry an
`expires` date:

```json
"audit": {
  "ignore": [
    {
      "advisory": "GHSA-pq67-2wwv-3xjx",
      "package": "tar-fs",
      "reason": "no fix upstream, only reachable from the test fixtures",
      "expires": "2026-12-31"
    }
  ]
}
```

An expired entry — or one with no valid `expires` — stops suppressing and the
advisory blocks again. Suppressions are meant to rot: the alternative is a
permanent exemption that nobody revisits. Active suppressions are counted in
`audit.suppressed` and ratcheted, so adding one shows up in the PR comment
rather than passing silently.

**Coverage** — lines, branches, functions, statements, each with a floor and a
ratchet. Not scored while a test fails: a test that stopped early covers less
code, and the thing to fix is the test.

**Duplication** — `jscpd` percentage, floor of 5% and a 0.2pp ratchet.

**Shape** — cyclomatic complexity, function length, nesting depth, parameter
count, file length. Computed by `.loopwright/scripts/lib/analyze-source.mjs`
on the TypeScript compiler API, so it does not depend on parsing ESLint
messages. Files matched by `sources.shapeIgnore` are left out of this family
and of no other (see [Tuning](#tuning)).

**Integrity** — the part that exists specifically because an agent is writing
the code. These are the tells that a green build was bought rather than earned:

| metric                          | why it is gated                                            |
| ------------------------------- | ---------------------------------------------------------- |
| `integrity.skippedTests`        | `it.skip` is the cheapest way to make a test stop failing   |
| `integrity.focusedTests`        | a stray `.only` silently disables every other test          |
| `integrity.assertionlessTests`  | a test with no `expect` always passes                       |
| `integrity.coverageIgnores`     | `/* v8 ignore */` raises coverage without adding a test     |
| `integrity.typeSuppressions`    | `@ts-ignore` makes a type error disappear rather than fix it |
| `integrity.lintSuppressions`    | inline `eslint-disable` does the same for lint              |
| `integrity.emptyCatches`        | an empty catch converts a failure into silent corruption    |

A name the file declares or imports from something other than a test runner,
such as a `fit()` that fits text, is not a test. It still counts when the call
reads like one, with `.only`, `.skip`, `.todo` or a function after the title,
because a project may wrap its runner. Global names, names taken straight from
one (`const fit = it.only`), and names imported from a known runner always count.
The known runners are `vitest`, `bun:test`, `node:test`, `mocha`, `jasmine`,
`ava`, `test`, `@jest/globals`, `@playwright/test`, `playwright/test`,
`@effect/vitest`, `@fast-check/vitest`, `@std/testing/bdd`,
`jsr:@std/testing/bdd` and `vite-plus/test`. The names looked at are `it`,
`test`, `xit`, `xtest`, `fit`, `describe`, `xdescribe`, `fdescribe` and `suite`.
One case is left out on purpose: a `fit`, `xit` or `xdescribe` imported from the
project's own helper and given no inline function, as in `fit('name', check)`.

**Spelled out, and not measured.** `integrity.typeSuppressions` counts
`@ts-ignore`, `@ts-expect-error` and `@ts-nocheck`. It does not count a cast
such as `value as any`, which silences the type checker as much, and the gate
does not look for `it.skipIf(...)` or `.catch(() => {})` either. Those are
just as forbidden, and review is what stops them.
`node .loopwright/loop/cli.mjs shortcuts` prints the spellings that the gate
measures, then, apart, the ones it does not: these three are in that list. The
pre-commit hook, which installs with the gate, refuses `as any` on the added
lines of staged `.ts`, `.tsx`, `.js`, `.jsx` and `.mjs` files, apart from
fixtures and `.loopwright/`, though the gate does not measure it. It matches
`.skip(` and `.only(` as any call of that name, where the gate counts only a
test's. It is not a verdict: `--no-verify`, or any other kind of file, goes past
it.

None of these show up as a failure in any conventional tool, which is exactly
why they need their own gate. All of them ratchet against the baseline, so
existing ones are tolerated and new ones are not.

## Tuning

Everything lives in `.loopwright/config.json`. Common adjustments:

- **Too noisy on an existing codebase** — take a baseline first; that alone
  silences all pre-existing debt.
- **A metric should warn, not block** — set `onRegression: "warn"`.
- **A limit is wrong for this codebase** — change `limits`, not the baseline.
- **A metric does not apply** — delete its entry; the gate only scores what is
  configured. Failing tests are the exception: they always block.
- **Test files drown the shape metrics** — list them in `sources.shapeIgnore`,
  then take a new baseline and say so in the PR:

  ```json
  "sources": {
    "roots": ["src", "tests"],
    "extensions": [".ts", ".tsx"],
    "shapeIgnore": ["**/*.test.ts", "**/tests/**"]
  }
  ```

  Those files stop counting towards size and complexity, and a `.skip`, a
  `.only` or an assertion-free test inside them still blocks. Accepted forms
  are `**/dir/**`, `**/*.suffix` and `**/file.ext`. Do not use `sources.ignore`
  for this: it removes a file from the integrity scan too.

Adding a metric means: collect the number in
`.loopwright/scripts/lib/collect-metrics.mjs`, add a policy entry to the
config, and optionally add a remediation line in
`.loopwright/scripts/lib/report.mjs` so the PR comment tells the agent what
to do about it.
