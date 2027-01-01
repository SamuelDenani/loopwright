# Principles

## Context

The destination is near-autonomy, done properly rather than for hype: an
agent takes a task to a merged change with a human stepping in only where
a human is genuinely needed. The opinions in this document are the
preconditions of that destination, not constraints on it. An agent that
merges on its own is only acceptable if "done" is a mechanical verdict that
cannot be bought. The gate as sole authority, the integrity signals and the
ratchet are what make that verdict mechanical.

This document is descriptive. No skill consults it, no gate checks it, and
no RFC is required to carry a classification line. Its job is to name the
boundary between what is fixed and what is swappable, so the boundary stops
being re-argued case by case.

An opinion is **core** when the rule has no knob. That is a statement about
the rule only. It does not say the rule is frozen, and it does not say the
action the rule governs has no knob: an action may be configurable when the
rule itself provides for it, as P8 does.

How far autonomy may eventually reach is deliberately not declared here.
Declaring a limit would turn a precondition into a ceiling. Nothing in this
document may foreclose an alert-driven investigate, fix, deploy sequence,
and the limit is a decision to revisit only if an actual problem appears,
not a gap to fill pre-emptively.

For how work flows from an RFC to a merged change, see
`docs/loopwright/loop-harness.md`. For how a verdict is reached, see
`docs/loopwright/quality-gate.md`.

## Core opinions

- **P1 — Flow.** Work flows RFC, then tasks, then PRs. Where they are tracked
  is detail (T10), and their approved text is readable from where the PR is
  reviewed. State lives in artifacts, never in session memory. The trigger is
  detail; the flow is core.
  - `rejects:` a loop that keeps task state in session memory instead of a
    committed artifact, so a crashed session loses the work; a tracker that
    holds the only copy of an approved text where the reviewer of the PR cannot
    read it.
  - `enforced by:` `.claude/skills/execute-issue/SKILL.md`,
    `.loopwright/tracker/lib/rfc-folder.mjs`, which writes the approved text
    into the RFC folder of the repo and reads it back, and
    `.loopwright/tracker/adapters/agentask-write.mjs`, which writes those files
    before it edits the card
- **P2 — Done.** "Done" is determined by configured checks, never by the
  judgement of whoever merges. A merge, autonomous or not, requires every
  configured check green for the current diff and review findings resolved.
  - `rejects:` a merge, autonomous or human, over a red configured check or
    an unresolved review finding.
  - `enforced by:` `.loopwright/scripts/quality-gate.mjs`,
    `.claude/skills/babysit-pr/SKILL.md`
- **P3 — Ratchet.** Quality is a ratchet against a committed baseline, with
  per-file debt grandfathered. The baseline is measured state:
  machine-written, engine-schema'd, host-committed, never hand-edited, and
  never regenerated to hide a regression. It is not the policy file P7 names.
  - `rejects:` regenerating `.loopwright/baseline.json` to make a regression
    disappear.
  - `enforced by:` `.loopwright/scripts/lib/evaluate.mjs`
- **P4 — Integrity.** Green earned versus green bought — the integrity
  signals — is a first-class concern, not an add-on.
  - `rejects:` a gate that scores correctness and coverage but leaves the
    integrity metrics out, so a suite made green with `.only` and empty
    catches still passes.
  - `enforced by:` `.loopwright/scripts/lib/collect-metrics.mjs`
- **P5 — Failure blocks.** Infrastructure failure blocks. Disabling a
  configured check is itself a violation.
  - `rejects:` switching a configured collector off, or letting a collector
    that failed to run read as "no data" and merely warn.
  - `enforced by:` `.loopwright/scripts/lib/evaluate.mjs`
- **P6 — Mediation.** Agents communicate and coordinate through a mediator,
  never peer to peer.
  - `rejects:` agents that message each other directly instead of through
    the mediator that dispatched them.
  - `enforced by:`
- **P7 — Policy.** All loopwright policy lives in one versioned file under
  `.loopwright/` in the host repo, and the engine's defaults are frozen.
  Changing what the gate demands is a PR in the host repo. The file of the
  user (`~/.loopwright/config.yml`) is not policy. It takes a closed list of
  keys, none of which can change what the gate demands, and any other key is
  refused.
  - `rejects:` a second policy file, an environment variable that changes a
    verdict, or a loopwright update that moves a host's verdict without a
    breaking release.
  - `enforced by:` `.loopwright/scripts/lib/paths.mjs`,
    `.loopwright/tracker/lib/settings.mjs`, which refuses any key of the user
    file that it does not list, and any tracker or workers key of the
    project file that it does not list
- **P8 — Irreversibles.** Irreversible actions require a human by default.
  Automating one is an explicit opt-in in the host's config file.
  - `rejects:` a harness that merges, tags, publishes or deploys without an
    explicit opt-in entry in the host's config file.
  - `enforced by:` `.claude/skills/babysit-pr/SKILL.md`
- **P9 — Test first.** Strict TDD: the test comes before the implementation.
  - `rejects:` a step that writes the implementation first and backfills a
    test that was never seen to fail.
  - `enforced by:` `.claude/agents/coder.md`
- **P10 — Fresh review.** Fresh-context review: every diff is reviewed by an
  agent that did not write it.
  - `rejects:` the agent that wrote a diff reviewing its own diff.
  - `enforced by:` `.claude/agents/reviewer.md`
- **P11 — Vertical slices.** A unit of work is a vertical slice, never a
  horizontal layer.
  - `rejects:` a unit of work that delivers a horizontal layer, such as
    "define all the types", instead of a slice that ships on its own.
  - `enforced by:` `.claude/agents/sub-issue-reviewer.md`
- **P12 — Vocabulary.** The metric vocabulary and its semantics are core and
  closed. Connectors measure and never invent a key: per metric, a connector
  reports a value for a core-owned key, or `unconfigured` (warns forever,
  never blocks on its own), or `failed` (always blocks).
  - `rejects:` a connector that reports a metric key core does not define.
  - `enforced by:` `.loopwright/scripts/lib/collect-metrics.mjs`
- **P13 — Bookkeeping.** What may run together, what is finished and what may
  be reopened are computed from recorded facts, never recalled by the agent
  that directs the work.
  - `rejects:` an orchestrator that starts a task the check refused without
    the author's recorded word, or marks work done without evidence.
  - `enforced by:` `.loopwright/loop/lib/ledger/checks.mjs`,
    `.loopwright/loop/lib/ledger/next.mjs`,
    `.loopwright/loop/lib/ledger/order.mjs`,
    `.loopwright/loop/lib/ledger/ready.mjs`, and
    `.loopwright/loop/lib/outcome-done.mjs`, which refuses an answer of "done"
    with no evidence
- **P14 — Ground.** What the loop ships is method. What is true of a host is
  written in the host, by its onboarding, and approved there. No agent touches
  code without it.
  - `rejects:` a shipped agent file that states a host's rule, or a dispatch
    with no persona.
  - `enforced by:` `.loopwright/loop/lib/dispatch-prompt.mjs`,
    `.loopwright/tests/shipped-method-only.test.mjs`

**The P2/P8 division of labour.** P2 decides what "done" is: every
configured check green for the current diff and review findings resolved.
P8 decides who may act on an irreversible action. Nothing may silently
remove the human from an irreversible action; who merges is a default, and
a configurable one. Which CI step may fail the build is mechanics and lives
in `docs/loopwright/quality-gate.md`.

**The irreversibles.** Enumerated today: merge, publishing a tag or
release, and deploy. The list is not exhaustive. Everything else the
harness automates is reversible and needs no opt-in: a closed issue
reopens, `gh pr ready` can be undone, and comments can be edited. A version
bump is not irreversible: it lives in a file inside the PR, and the human
sees it in the same act as the merge.

**The baseline is measured state.** `.loopwright/baseline.json` belongs to
P3. What separates it from the policy file is hand-editing: the policy file is
meant to be edited by hand, and the baseline never is. The host commits the
baseline and leaves its content to the engine.

**An artifact exists before production.** A tracked item and a PR exist before
anything reaches production, because P1 requires the artifact. Without it
there is nowhere for a diagnosis to live, and a fix deployed without a
trail is green without evidence.

**An empty enforcement pointer is a finding.** An entry whose
`enforced by:` line is empty names a gap. The gap is closed by building the
enforcement, never by writing a pointer to a file that does not enforce the
opinion.

## Detail territory

**Defaults are opinions too.** Every territory ships with one recommended
default, wired out of the box, the way framework starters ship `eslint`. A
default is never a requirement: there is always a documented way to swap it.
The one exception to the swap rule is T6, the engine's implementation
language, which has no swap route.

| id | Territory | Seam | Default |
|---|---|---|---|
| T1 | Host language/ecosystem and the tools that measure it | `connector` | `js` |
| T2 | Stack detection and toolchain installation | `toolchain provider` | `mise`, never required |
| T3 | Where and how agents execute | `runtime` | local session, each agent opened as a subagent; in a session that Agentistics opened, visible sessions (`workers.provider` decides otherwise): `docs/loopwright/workers.md` |
| T4 | Thresholds and tolerances | — | already config-driven |
| T5 | Agent host | `agent-host` | Claude Code |
| T6 | Engine implementation language | — | Node |
| T7 | Release tool | `release` | `changesets`, internal, host-first |
| T8 | How work enters the pipeline | `intake` | hand-written RFC |
| T9 | How a repo is divided and described | `persona` | `map.yml` and one builder and one reviewer persona per area, written by `/onboard` |
| T10 | Where work is tracked | `tracker` | `github` (issues), required when there is no integration; an integration can hold the work instead, or together with issues that mirror it. T8 is how work enters; this is where it is kept. `docs/loopwright/tracker.md` says how to choose |

A default is the recommended choice for that territory. Where the territory is
built, the default names what runs today. Where it has no implementation yet,
the default names what it will be built with.

This document defines no contract for these territories. Each belongs to
its own RFC. T5 is the one exception.

T6 is independent of T1: CI written in a different language than the project
is ordinary, so a Go host needing Node in CI is not coupling.

**T5 is a contract of exactly four capabilities** the loop requires of its
agent host:

1. Dispatch a subagent with fresh context and an explicit payload.
2. Restrict tools per role.
3. Choose a model tier per task.
4. An external reviewer that can write on the PR.

Anything the loop needs beyond those four is leakage: it either enters the
contract as a core change, or it is a bug.

Capability 2 is load-bearing for P10. A reviewer is read-only by being handed
no write tools, not by being told to behave.

The engine has zero coupling here: nothing under `.loopwright/scripts/`
depends on Claude, agents, skills or sessions. The dependency goes one way:
`.loopwright/loop/` may import from it, and never the reverse.

## Classification rule

If a change alters what counts as done, or how work flows, it is core. It
must be argued against the opinions above.

If a change alters how a fact is measured, or where a step runs, it belongs
behind a contract, with a default implementation.

## Amendments

Changing a core opinion is an explicit amendment: a dated entry naming the
RFC that changed it.

Ids are stable. Amendments never renumber. A withdrawn opinion stays in
place, and keeps its id, in the form `P4 (withdrawn, RFC #N)`.

- 2026-12-31, RFC #33: added P13 (Bookkeeping) and P14 (Ground), and the
  territory T9 (how a repo is divided and described). No earlier id, name or
  wording changed.
- 2026-12-31, RFC #32: P1 now says RFC, task and PR, so that where they are
  tracked is detail, and adds that their approved text is readable from where
  the PR is reviewed. P7 now says that the file of the user is not policy.
  Added the territory T10 (where work is tracked). "An artifact exists before
  production" says a tracked item where it said an issue. Two sentences of the
  Context say a task and an RFC where they said an issue. T3's default names
  the opener: a local session, with each agent opened as a subagent, and
  `workers.provider` opens visible sessions instead. No id or name changed.
- 2027-01-01, RFC #116, task #134: T3's default now depends on who opened the
  session: a session that Agentistics opened opens visible sessions, any other
  opens subagents, and `workers.provider` decides otherwise. No id or name changed.
- 2027-01-01, RFC #116, task #123: T10's default now says that issues are required when
  there is no integration, and that an integration can hold the work instead, or
  together with issues that mirror it. No id or name changed.
