# loopwright

This repo is loopwright itself, so nothing in it may make "done" a judgement
call or buy a green build — it is held to the opinions it ships
(`docs/loopwright/principles.md`). Its engine lives in
`.loopwright/scripts/`, its tests in `.loopwright/tests/`
(`cd .loopwright && npx vitest run` runs them).

A PR that changes something for whoever uses loopwright carries a release note
(`.changeset/README.md`). A PR named `Release v<version>` publishes when it is
merged, so only the owner merges it: never merge one yourself.

<!-- loopwright:start -->
## loopwright

In this repo, "done" is a mechanical verdict from configured checks, never
the judgement of whoever merges: quality is a ratchet against a committed
baseline, and a green build has to be earned rather than bought. Those
opinions are enforced by the loopwright layer vendored under `.loopwright/`:
an RFC-driven flow, an agentic execution loop, and a CI quality gate. Read
`docs/loopwright/principles.md` for the opinions in full and what each one
refuses, `docs/loopwright/quality-gate.md` for how a verdict is reached, and
`docs/loopwright/loop-harness.md` for how work flows from an RFC to a
merged PR (the `/grill-rfc`, `/execute-issue`, and `/babysit-pr` skills),
`docs/loopwright/tracker.md` for where RFCs and tasks live, and
`docs/loopwright/onboarding.md` for `/onboard`, which `/grill-rfc` and
`/execute-issue` check before they start, and for every `loop` command.

### Commands

```bash
node .loopwright/scripts/run-report.mjs --all   # collect all reports
node .loopwright/scripts/quality-gate.mjs       # run the gate (what CI runs)
node .loopwright/scripts/quality-gate.mjs --update-baseline
node .loopwright/loop/cli.mjs commands          # what this repo runs to check itself
node .loopwright/loop/cli.mjs shortcuts         # the forbidden acts, as spelled here
```

### Working on a PR

The `Quality gate` workflow blocks the merge. `.loopwright/scripts/quality-gate.mjs`
is the only step that can fail the build; every other step writes a report and
exits 0.

A verdict is the CI check `Quality gate` or, when `verdict.local` is true in
`.loopwright/config.json`, the `Quality gate (local)` status that `git push`
computes on this machine and publishes on the commit. Such a push takes as long
as the gate. If it is refused for having no verdict, fix the cause it names.
A new clone needs `npm ci --prefix .loopwright` once, or its pushes carry no
verdict and nothing warns.

When the gate is red:

1. Read `.loopwright/reports/quality-gate.json` — it has the verdict, every
   metric with its baseline and current value, and `evidence` with `file:line`
   for each finding. In CI the same content is in the PR comment, the step
   summary, and the `quality-reports-*` artifact.
2. Fix the blockers listed under `What to do`. Re-run
   `node .loopwright/scripts/run-report.mjs --all && node .loopwright/scripts/quality-gate.mjs`
   to confirm before pushing.
3. Warnings do not block. Fix them if they are cheap; do not let them distract
   from the blockers.

### Do not do these

A green build is earned. Seven acts buy one instead, and none of them is ever a
way out:

- skipping a test
- focusing a test, so that the others do not run
- writing a test with no assertion, or with one that cannot fail
- hiding code from the coverage
- silencing the type checker
- silencing the linter inline
- swallowing an error

`node .loopwright/loop/cli.mjs shortcuts` prints how this repo spells each one,
and which spellings the gate measures. A spelling it does not measure is just as
forbidden.

Also forbidden:

- deleting a failing test instead of fixing it
- regenerating `.loopwright/baseline.json` to make a regression disappear
- adding an `audit.ignore` entry for an advisory that does have a fix available
- pushing with `--no-verify`, or posting a `Quality gate` status by hand

Dependency advisories have no dev/prod exemption — a critical blocks wherever
it is in the tree, and a high warns. Upgrade the dependency. Only when there is
genuinely no fix upstream, add an `audit.ignore` entry with an `expires` date
and explain it in the PR description.

The baseline is a ratchet, not a knob. Only regenerate it when the metrics
genuinely improved, and say so explicitly in the PR description.
<!-- loopwright:end -->

<!-- loopwright:areas:start -->
## Areas of this repo

- `loopwright-loop-commands`: .loopwright/loop/commands/**. Builder: Inês, `.loopwright/personas/loopwright-loop-commands/builder.md`
- `loopwright-loop-lib`: .loopwright/loop/lib/**. Builder: Lena, `.loopwright/personas/loopwright-loop-lib/builder.md`
- `loopwright-scripts-adapters`: .loopwright/scripts/adapters/**. Builder: Mira, `.loopwright/personas/loopwright-scripts-adapters/builder.md`
- `loopwright-scripts-lib`: .loopwright/scripts/lib/**. Builder: Elsa, `.loopwright/personas/loopwright-scripts-lib/builder.md`
- `loopwright-tracker-adapters`: .loopwright/tracker/adapters/**. Builder: Sofia, `.loopwright/personas/loopwright-tracker-adapters/builder.md`
- `loopwright-tracker-commands`: .loopwright/tracker/commands/**. Builder: Amara, `.loopwright/personas/loopwright-tracker-commands/builder.md`
- `loopwright-tracker-lib`: .loopwright/tracker/lib/**. Builder: Leila, `.loopwright/personas/loopwright-tracker-lib/builder.md`
- `rest`: everything that no other area covers. Builder: Freya, `.loopwright/personas/rest/builder.md`

Before you work by hand in one of these areas, read the builder persona on its line and take it on, with its closing part for a session that works directly with a person. Nothing forces your session into a role, and the method and the rules of this file win over a persona. Work that the loop dispatches gets its persona from the loop, so do not paste one into a brief.
<!-- loopwright:areas:end -->
