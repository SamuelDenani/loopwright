# loopwright

**"Done" is a mechanical verdict, not a judgement call.** loopwright is a CI
gate plus the loop that feeds it: it scores every PR against a committed
baseline, asks whether the green was earned or bought, and posts the verdict
as a comment an agent can act on without a human translating it first.
Vendor it into any JS/TS repo: it is opinionated about how work flows and how
"done" is judged, and agnostic about the tools that measure it.

> *A wright is a maker — a shipwright builds ships, a playwright builds plays.
> A loopwright builds loops.*

## Why

Ask an agent to make CI green and it usually will. Sometimes by fixing the code.
Sometimes by adding `.only`, deleting the assertion, dropping in a `@ts-ignore`,
or swallowing the failure in an empty `catch`. Those shortcuts are invisible to
the tools you already run — lint, `tsc` and the test runner all report success,
because success is exactly what you asked them about.

So loopwright asks two questions conventional CI doesn't:

**Did this PR make the repo worse?** Not "is this code good". Coverage,
duplication, complexity, file and function shape, advisories — each is scored
against a committed baseline with its own tolerance, and each file's existing
debt is grandfathered. A 400-line legacy file blocks nothing; adding a line to
it blocks. That's what makes the gate adoptable on a codebase with history: you
don't have to fix the past to start protecting the present.

**Was this green earned or bought?** Skipped tests, `.only`, assertion-free
tests, coverage-ignore hints, type suppressions (`@ts-ignore` and its kin),
inline `eslint-disable` and empty catch blocks are each a first-class metric,
ratcheted at zero tolerance. None of them fail any normal tool, which is
precisely why they need their own gate. The gate does not see a cast such as
`as any`: it is just as forbidden. A pre-commit hook refuses it in staged
JS and TS files, and review stops the rest
(`docs/loopwright/quality-gate.md` says what is and is not measured).

Hard floors sit on top of the ratchet (80% line coverage, 0 lint errors, 0
critical advisories, 5% duplication), so the baseline can't be ratcheted
downwards into nothing.

## What a blocked PR looks like

One comment, blockers first, each with a concrete instruction and `file:line`
evidence — written for the agent that has to fix it:

> ### ❌ Quality gate failed — 2 blocker(s)
>
> commit `4f1c9ae` · baseline `ece7656` · 1 warning(s)
>
> **🚫 Blockers**
>
> | | Check | Baseline | Now | Verdict |
> |---|---|---|---|---|
> | 🚫 | Line coverage | 84.67% | 78.42% | 78.42% is below the hard floor of 80% |
> | 🚫 | Focused tests (.only) | 0 | 1 | 1 exceeds the hard limit of 0 |
>
> **🛠️ What to do**
>
> 1. **Line coverage** (78.42%) — Add real tests covering the uncovered lines listed below. Do not add coverage-ignore hints.
> 2. **Focused tests (.only)** (1) — Remove `.only` — it silently disables every other test in the file.
>
> <details><summary>Evidence (file:line)</summary>
>
> **Focused tests (.only)**
> - `src/cart/total.test.ts:12` — `describe.only('applies the discount', () => {`
>
> </details>

The same content is written to `.loopwright/reports/quality-gate.json`, so a
babysitting agent reads structured findings instead of scraping logs. Warnings
and the full metric table are folded away; blockers are never buried.

## Install

Into a repo you already have (or one `create-next-app` just made):

```bash
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | bash
./setup.sh        # gh auth required: labels, branch protection, initial baseline
```

Then run `/onboard` in Claude Code, once. It maps the repo into areas and writes
a builder and a reviewer persona for each, in one PR that you merge. The loop
does not start without it. `docs/loopwright/onboarding.md` says how, and holds the
reference of every `loop` command.

`install.sh` is idempotent. It syncs the engine under `.loopwright/scripts/`
and the loop's CLI under `.loopwright/loop/`, copies integration files
(`.claude/`, `.github/`, `.githooks/`, docs) only when they're absent, and never
touches your `config.json` or `baseline.json`. Your stack stays yours:
loopwright owns `.loopwright/` and nothing else. Because it never overwrites an
agent or a skill, an install from v0.5.0 or older has to remove the old ones
first: the steps for each version are at the end of
`docs/loopwright/onboarding.md`.

It installs the latest [release](https://github.com/SamuelDenani/loopwright/releases)
and says which one. To choose, set `LOOPWRIGHT_VERSION` to a version such as
`0.2.0`, or to `main` for unreleased code:

```bash
curl -fsSL https://raw.githubusercontent.com/SamuelDenani/loopwright/main/install.sh | LOOPWRIGHT_VERSION=main bash
```

**Or use this repo as a template** if you'd rather own the layer itself — you
get the engine, its tests and its docs as a starting point to modify. Point
`sources.roots` in `.loopwright/config.json` at your code and re-baseline.

## Your toolchain is a detail

loopwright fixes the metric vocabulary and the verdict, never which tool
measures each metric — each collector picks an adapter, and the installer
detects which one you're on:

| Collector | Adapters |
|---|---|
| `typecheck` | `tsc` |
| `lint` | `eslint`, `biome` |
| `tests` + coverage | `vitest`, `jest`, `bun` (`bun test`) |
| `audit` | `npm-audit` |
| `duplication` | `jscpd` |

Anything the detector can't find is written as `unconfigured`: it warns forever
and never blocks, and it suppresses that family's hard floors — so a fresh app
with no test runner yet isn't held hostage by a coverage requirement it can't
meet. Wiring one up later is a config line. Turning a *configured* collector
back to `unconfigured` is itself a blocking violation, because disabling a tool
is not a way to pass the gate.

A tool that's configured but can't run writes `{ok: false, error}` and **blocks**.
Infrastructure failure must never look like success.

### Package managers

npm, pnpm, yarn and Bun all work. Adapters invoke bare binaries (`tsc`, `vitest`, …)
and the engine resolves them from your `node_modules/.bin` — never through
`npx`, which falls back to the registry and will happily download an unrelated
package of the same name when your dependencies aren't installed. The CI
workflow installs host dependencies with whichever package manager your lockfile
names, on the Node version your project declares (`.nvmrc`, `.node-version` or
`package.json`).

`audit` is the one collector that is npm-only: `pnpm audit --json` and
`yarn npm audit` emit a different report shape than `npm-audit` parses, so on a
pnpm or yarn host the detector leaves `audit` **unconfigured** rather than
wiring an adapter that would silently report zero advisories. A `bun.lock` host
is left the same way.

Bun as package manager and `bun test` as runner are separate things: a project
that installs with Bun and tests with vitest or jest gets that adapter. See
[tests under Bun](docs/loopwright/quality-gate.md#tests-under-bun) for what
`bun test` can and cannot measure.

### Private repos and Actions minutes

Every push gets a verdict, and it does not have to come from CI. The pre-push
hook scores the commit on your machine and publishes the result on GitHub, for
no minutes. Each clone needs `npm ci --prefix .loopwright` once, which installs
the engine and turns the hook on. On a private repo CI then runs only when a PR gets the `run-gate`
label, which `/babysit-pr` adds once, at the end, to PRs that target the default
branch. On a public repo, where minutes are free, CI keeps scoring every push.
What a local verdict is worth, and how to change the split, is in
`docs/loopwright/quality-gate.md`.

### Claude review in CI

Off by default, because every review spends Actions minutes. To have Claude
review each push to a PR that is not a draft:

```bash
gh variable set CLAUDE_REVIEW --repo <owner>/<repo> --body on
gh secret set CLAUDE_CODE_OAUTH_TOKEN
```

While it is off, the loop's own `reviewer` agent, on your machine, is the only
automatic review. A PR opened outside the loop gets none.

## The loop

The gate is the enforcement half. The other half is how work reaches it:

```
/onboard ──► RFC ──/grill-rfc──► tasks ──/execute-issue──► draft PR ──/babysit-pr──► ready, green
 once        agent                parent and          planner (Opus)       gate red → fix & push
             interrogates         blockers            coder (Sonnet, TDD)  green → ready for review
             the design                               reviewer (fresh ctx) review findings → answer
```

RFCs and tasks are GitHub issues unless you opt into the Agentistics board, alone or
with the issues mirrored, which is experimental: `docs/loopwright/tracker.md` says how,
and what lives where. The
specialists open as visible sessions of Agentistics when Agentistics opened the
session, and as subagents otherwise; also experimental: `docs/loopwright/workers.md`.

Four Claude Code skills (`.claude/skills/`) and the agents they open
(`.claude/agents/`) drive it. The agents hold method only. What is true of your
repo, its areas and rules, is written in it by `/onboard` and opens every task
as a persona. What may run together and what is finished comes from a ledger that
refuses what is not proven, not from an agent's memory. State lives in
artifacts: the refined RFC in its tracker, a committed spec in `docs/specs/`, one
commit per plan step, the PR conversation. The ledger is the exception: it is
on the machine that runs the loop, so another machine starts without it
(`docs/loopwright/onboarding.md`, under "Limits").

Two rules hold the whole thing together: **"done" is the gate's verdict,
never the judgement of whoever merges**, and **an irreversible action
needs a human unless automating it has been explicitly opted into** —
loopwright ships no such opt-in today, so nothing in the harness merges. Both
are stated in full in `docs/loopwright/principles.md` (P2 and P8).

## Running it

```bash
node .loopwright/scripts/run-report.mjs --all   # collect every report
node .loopwright/scripts/quality-gate.mjs       # score them (exactly what CI runs)
node .loopwright/scripts/quality-gate.mjs --update-baseline
```

Exit codes: `0` pass (warnings allowed), `1` blocked, `2` could not run. Only
`quality-gate.mjs` can fail the build — every collector exits 0 and writes a
report, so one broken tool still leaves you a complete picture and one
authoritative verdict.

## How it's wired

| Piece | Where |
|---|---|
| Principles — what is fixed, what is swappable | `docs/loopwright/principles.md` |
| Flow overview | `docs/loopwright/loop-harness.md` |
| Onboarding, every `loop` command, upgrading | `docs/loopwright/onboarding.md` |
| Where RFCs and tasks live: GitHub issues or the board | `docs/loopwright/tracker.md` |
| Specialists as subagents or as visible sessions (workers) | `docs/loopwright/workers.md` |
| Gate design, metric by metric | `docs/loopwright/quality-gate.md` |
| Gate engine + adapters | `.loopwright/scripts/` |
| Loop CLI: `node .loopwright/loop/cli.mjs` lists its commands | `.loopwright/loop/` |
| Tracker CLI: `node .loopwright/tracker/cli.mjs` lists its commands | `.loopwright/tracker/` |
| Map and personas of your repo, written by `/onboard` | `.loopwright/map.yml`, `.loopwright/personas/` |
| Policy (metrics, limits, collectors) | `.loopwright/config.json` |
| Ratchet | `.loopwright/baseline.json` |
| Agents / skills | `.claude/agents/`, `.claude/skills/` |
| CI | `.github/workflows/` |
| Installer / one-time GitHub setup | `install.sh`, `setup.sh` |

## Requirements

- Node ≥ 20.11 — the engine and the loop's CLI run on Node. A `package.json` is
  needed for the gate, since today's adapters measure a JS/TS repo; a repo with
  none gets the loop and no verdict, and every PR stays a draft
- npm, pnpm or yarn — the engine and its CI workflow detect which from your lockfile
- [`gh`](https://cli.github.com), authenticated
- [Claude Code](https://claude.com/claude-code) locally. The
  [Claude GitHub App](https://github.com/apps/claude) and the
  `CLAUDE_CODE_OAUTH_TOKEN` secret only if you turn the review on, or mention
  `@claude` on GitHub

## This repo runs on itself

The engine that ships to your repo lives here under `.loopwright/scripts/`,
covered by its own tests in `.loopwright/tests/`, gated by the same workflow that
will gate your PRs — baseline, integrity metrics and all. If the gate is wrong,
it's wrong here first.

## Credit

The onboarding and the ledger take ideas from
[AIPe](https://github.com/blpsoares/aipe), read at commit `ba0c7f4`. What was
taken is the mechanism, and no code: areas found first from workspaces and nested
manifests; agents that answer with a JSON report which the CLI checks and writes,
saving each at once; a name for every person of the map, the coordinator
included; the five kinds of relation between areas; the rule for what may start
together (blockers closed, no path of a running task, room under a limit); and one
review for each area that a change touches.

## License

MIT — see [`LICENSE`](LICENSE). Vendoring the layer does not license your repo;
what `install.sh` copies is yours to modify.
