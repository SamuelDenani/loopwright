---
name: grill-rfc
description: Grill the author of an RFC relentlessly until the design is fully settled, then rewrite its text as the refined RFC (preserving the original) and break it into tasks with dependencies. Usage - /grill-rfc <reference>.
---

# Grill an RFC

The argument is the reference of an RFC, as `show` prints it in `ref` (`<N>` below).
The user has written their initial deliberation in its text; your job is to
interrogate it until you reach a shared understanding, then turn the result into
the refined RFC and its tasks.

## 0. Onboarding

Before any work, ask whether this repo was onboarded:

```bash
node .loopwright/loop/cli.mjs onboard status
```

- Exit 0: go on.
- Exit 1: say what `status` lists as missing, and start `/onboard`. Do nothing
  of this skill until it is complete.
- Exit 2: report the error and stop.

Then ask which tracker is in use, and tell the person the line it prints. A
`tracker` command exits 0, 1 (refused), 2 (could not run) or 3 (the tracker could
not be asked): at 3, say what it printed and stop.

```bash
node .loopwright/tracker/cli.mjs which
```

## 1. Load

```bash
node .loopwright/tracker/cli.mjs show <N>
node .loopwright/tracker/cli.mjs text <N>
```

Abort unless `kind` is `rfc`. The deliberation in the text seeds the design tree
below — its central decision is the root. With a deliberation and no RFC yet,
`node .loopwright/tracker/cli.mjs create-rfc --title "<title>" --body-file deliberation.md`
makes one: `<N>` is the first line it prints.

Then create the run's **native task spine** (TaskCreate), in this order:
`Grill` · `Reverse grill` · `Architect` · `Rewrite RFC body` ·
`Draft sub-issues` · `Review sub-issues` · `Create sub-issues`. No dependency
edges — the spine is sequential and reads that way by id.

Keep it live for the rest of the session. A phase goes in_progress when it
starts and completed when its output is **adjudicated**, not when an agent
replies. A phase that did nothing still completes, with the reason in its label
("no boundaries — 7 decisions internal").

**One task per agent dispatch, except the fact-finding sub-agents of §2**, which
fold into the `Grill` task's label ("Grilling: round 3, 4 questions open"). The
review fan-outs (`boundary-reviewer` in §2c, `set-reviewer` and the per-draft
`sub-issue-reviewer`s in §4b) each get their own native task: they are bounded,
and the stretches where the user is in the dark.

## 2. Grill

Interview the user relentlessly until you reach a shared understanding. Map
this as a **design tree**: every decision branches into the decisions that
hang off it.

Work the tree in **rounds**. The **frontier** is every decision whose
prerequisites are already settled — the questions you can ask _now_ without
guessing at answers you haven't heard yet. Ask the whole frontier in one
round: number each question and give your recommended answer. Then wait for
the user's answers before the next round.

Each question should be formatted like so:

```
❓ **Q1** - **<question title>**: <question body, might be multiple paragraphs, including multiple choices>

➡️ <your recommended answer>
```

Each round the user answers reshapes the tree — settled decisions push the
frontier outward and unblock questions that depended on them. Recompute the
frontier and ask the next round. A question whose answer depends on another
question still open in this round belongs to a _later_ round, not this one.

Finding _facts_ is your job, never the user's. When a frontier question needs
a fact from the environment (this codebase, the quality gate config, an
upstream library, existing issues), dispatch a sub-agent to find it. Don't block
on it: only the questions downstream of it wait for the report. The _decisions_
are the user's — put each to them and wait.

A question about the code goes to the **investigator**, sent as the builder of the
area it is about (the areas are in `.loopwright/map.yml`). Write the brief as
JSON, every field needed (`symptom` is the question, the one criterion says what
the answer must show), and open the agent with the prompt that this prints.
`cause` in its answer holds where the fact is and what it is, `reproduced` is that
you saw it, `ruledOut` the other place that you checked; a fact that cannot be
found comes back `blocked`:

```json
{ "role": "investigator", "task": 33, "title": "...", "symptom": "...",
  "paths": ["dir/**"], "outside": ["Changing any file."], "done": "The question is answered.",
  "criteria": [{ "id": "A1", "action": "...", "effect": "...", "check": "..." }] }
```

```bash
node .loopwright/loop/cli.mjs brief --input <brief file>
```

Exit 1: fix the brief as the lines say; nothing is recorded.

The grill is done when the frontier is empty: every branch of the design tree
visited, nothing left silently assumed. The user may explicitly defer a
branch — that is a settled decision too; it leaves the frontier and lands in
the RFC's **Open questions**, not in limbo.

## 2b. Reverse grill

An empty frontier proves *you* understand the user, not that the user understands
what is about to be built. So before closing, flip the table: the questions test
the user, same `❓/➡️` format, but the ➡️ line is what the settled design says
(revealed after they answer).

Draw them from the places where surprises hide:

- **Business-rule branches** — walk the ifs of the settled design as
  concrete scenarios: "an order with X and Y arrives — what does the system
  do?" Every conditional the RFC implies should be exercised at least once,
  edge cases first.
- **Connection points** — where the new piece touches existing behavior:
  "this changes `<module>`; what happens to <existing flow> after this
  ships?" Include the non-obvious blast radius you found while gathering
  facts.
- **What each touched area says must never break** — for every area of
  `.loopwright/map.yml` that the settled design touches, read its `rules`
  and the repo-wide `never`, and ask one scenario that would break each:
  "after this ships, <rule>: what keeps it true when <the change> happens?"
  An answer that cannot say what keeps it true is a gap, and the design is
  reopened there.

An answer that diverges from the settled design means that branch was **not**
settled: reopen it on the frontier (the divergence is the question). An "I don't
know" is a gap, not a failure: explain, then re-check with another scenario.

The session is done when both directions hold: your frontier is empty AND
the user's answers match the design. Do not move to step 3 until the user
confirms you have reached a shared understanding.

## 2c. Architect the boundaries

Only once both directions hold. Mark `Architect` in_progress.

### Extract the ledger

Walk the settled design tree. A decision earns a place only if it creates or
changes something **two parties must agree on**:

- a new or changed module, service, or process
- a public interface or API shape
- a data contract or schema
- ownership of persisted state
- a deployment or trust boundary

Algorithm choice, library choice, naming and file layout never qualify. When a
decision is arguably internal, it **is** internal — this phase is biased
toward producing output, and the rule exists to counteract that.

Group qualifying decisions **by seam**, not by decision: several decisions
touching `app <-> Redis` collapse into one boundary. That grouping is what
caps the diagram count.

```
BOUNDARIES
  app <-> Redis    — decisions: workers read from Redis; Redis holds job state
  client <-> API   — decisions: expose GET /jobs/:id

EXCLUDED (internal)
  use a worker pool               — no party outside the module observes it
  retry with exponential backoff  — implementation of an existing contract
```

The EXCLUDED list is **mandatory and reasoned**. It turns a silent judgment
into an explicit claim the user can scan in seconds.

**Zero boundaries is a legitimate outcome** — but declaring everything internal is
the cheapest way to skip this phase, so review it anyway (next step). Only once
the reviewer confirms: report it plainly, complete `Architect` with the reason in
its label ("no boundaries — 7 decisions internal"), and go to §3.

### Review the extraction

Dispatch the **boundary-reviewer** agent (its own native task) with the
settled design tree and the ledger. Adjudicate every finding yourself — apply,
reject with a reason, or park. It reviews; you rewrite.

Give the user one changelog line for this round — `boundary-reviewer: no
change`, or what you changed and why — never the raw verdict. It is the standing
evidence for whether this reviewer earns its place.

Dispatch it even when BOUNDARIES is empty: a missed seam surfaces as an EXCLUDED
entry that meets the test. Running it before the drawing means a boundary that
should not exist is never drawn.

### Draw

One diagram per boundary, type chosen to show what was decided:

| Type | Use when |
|---|---|
| `flowchart` | structural seam — who talks to what, what crosses |
| `sequenceDiagram` | the decision was about ordering or handshake across the seam |
| `erDiagram` | the boundary is a data contract |

Each diagram carries two to four lines: what crosses the seam, who owns what,
and which settled decisions it encodes.

**Stay inside a conservative mermaid subset.** No validator exists here, and
invalid syntax renders as a broken code block on GitHub at exactly the moment
the user is meant to be approving:

- alphanumeric node ids only
- no `%%{init}%%` directives
- no `classDef`, `style` or `click`
- no nested subgraphs
- quote any label containing punctuation

### Post and gate

All diagrams go in **one** comment on the RFC, so revisions edit it in place
instead of stacking. Write `architecture.md` in the same scratch directory as
the drafts, and never commit it to the repo:

```bash
node .loopwright/tracker/cli.mjs comment <N> --body-file architecture.md
node .loopwright/tracker/cli.mjs comment <N> --body-file architecture.md --replace <id>
```

The first line it prints is the comment's `<id>`, the second its address: revisions
use the first with `--replace`. Give the user the ledger and the address, and ask
for approval.

Two gates:

- **Theirs.** Approve, or say what is wrong. A correction that reveals a
  decision which was never actually settled reopens that branch on the §2
  frontier — go back and grill it.
- **Yours.** If a seam cannot be drawn without inventing a fact nobody
  decided, that is a frontier question. Stop and ask; never guess.

On approval, complete `Architect`: its output is the approved diagrams, so it
closes here, not when the boundary-reviewer's findings were adjudicated.

The architecture stays in the comment and **never enters the RFC body**: the
planner in `/execute-issue` reads the body via `text`, which prints no
comments, so a diagram that drifts cannot become what a planner plans from. Its
consumers are the sub-issue phase and the user's eyes; its job ends when the
sub-issues are created.

## 3. Rewrite the RFC

Mark `Rewrite RFC body` in_progress.

Replace the text; the tracker keeps the original deliberation by itself (audit trail):

```bash
node .loopwright/tracker/cli.mjs write <N> --body-file refined.md
```

Refined RFC structure: **Summary** · **Context** · **Decision** (the settled
tree, with the reasoning that settled contested branches) · **Scope** /
**Non-goals** · **Risks** · **Task breakdown** (mirrors the sub-issues about
to be created, with dependency edges) · **Open questions** (the explicitly
deferred branches).

## 4. Draft the sub-issues

Mark `Draft sub-issues` in_progress. Drafts are **files**, not issues —
`draft-<slug>.md` in a scratch directory. Nothing reaches the tracker until the
user approves: splitting or merging real issues leaves orphaned
relationships, while splitting a file is free.

Draft them **granular from the start**: the review rounds below are a safety net,
and the cheapest way to avoid loops is not to draft a fat sub-issue. Where the
ledger has seams, they are the split lines.

A draft is correctly sized when all three hold:

1. **One seam** — it crosses at most one boundary from the ledger. If the
   ledger is empty: it changes exactly one observable behavior, and every
   acceptance criterion describes that one behavior.
2. **Co-true criteria** — three to seven acceptance checkboxes, all true
   together or all false together.
3. **Vertical slice** — test plus implementation plus wiring, shippable
   alone. Never a horizontal layer such as "define all the types".

Draft body, in this order: a first line `Parent RFC: #<N>` (no `#` when `<N>` is not a whole number; `/babysit-pr` finds
the RFC by it), then `Paths:` (the paths it expects to touch, each `dir/**` or an
exact file in backticks, separated by commas: ``Paths: `a/**`, `b/notes.md` ``;
`/execute-issue` takes the backticks off) and `Areas:` (the areas of `.loopwright/map.yml` that those paths
belong to, `rest` for what none covers), then goal, acceptance criteria
(checkboxes), pointers into the RFC, and which drafts it is blocked by.

Draft each criterion in one shape, which a review later answers by its id:

```markdown
- [ ] **A1** <action> → <effect>
      Check: <how someone verifies it>
```

The action is something somebody does, the effect is what is observable
afterwards, and the check is how to see it: a command, a named test, or a
thing to read. A criterion that lacks one of the three is not finished. The
ids are `A1`, `A2`, ... within the draft, and they never change once the
set is approved.

Then **log the whole set to the user** — titles, one-line goals and the
dependency edges. This is visibility, not an approval gate: do not wait.

## 4b. Review the sub-issues

Mark `Review sub-issues` in_progress. Reviewers review only. You adjudicate
every finding — apply, reject with a reason, or park — and you do all the
rewriting.

**First the set.** Dispatch the **set-reviewer** agent (its own native task)
with the refined RFC, the ledger and every draft path. It judges coverage,
overlap, minimality and edges. Adjudicate, then rewrite the drafts.

Set findings change *which drafts exist*, which is why this runs first: in
parallel, every per-draft review of a doomed draft is wasted and the draft the
set-reviewer invents gets no review at all.

**Then the drafts.** Dispatch one **sub-issue-reviewer** per draft, in
parallel, one native task each (`Review: <title>`). Each gets exactly one
draft path plus the RFC and the ledger — never the other drafts. Adjudicate,
then rewrite.

**Converge.** If the draft round produced any split or merge, run the
set-reviewer once more on the revised set, and give each newly-born draft its one
sub-issue review (suffix those native tasks `(round 2)`). Cap at **one**
re-entry; then adjudicate the residuals yourself and carry them into the approval
message.

After each round give the user one line — never the raw verdicts:

```
set-reviewer: 2 gaps, 1 overlap → added draft-migrate-jobs, merged draft-b + draft-c
sub-issue-reviewers (6): 1 split → draft-api split into draft-api-read, draft-api-write
boundary-reviewer: no change
```

## 4c. Approve, then create

Present the final set for approval — titles, one-line goals, dependency edges,
paths and areas, and any residual findings you parked — as waves: what starts
now, and what waits and for what. A task waits for its blockers, and for any
task of the wave with paths that overlap its own; no more than `loop.maxParallel`
of `.loopwright/config.json` start together (3, with no such key or no file). `next` has the last word once the issues
exist: it also counts shared files and other RFCs.

```
wave 1   catalog page     catalog     a/**
         card balance     payments    b/**
wave 2   pay with a card  checkout    c/**   waits for: card balance
```

If the user rejects it, treat their objection as a set-level finding: apply it,
re-run the set-reviewer once, sub-issue-review only newly-born drafts, and
present again. A user objection is never parked, and the re-entry cap does not
apply.

On approval, mark `Create sub-issues` in_progress.

Create in dependency order, blockers first, so every reference exists before
something references it. Each call prints the reference of the new task on its
first line: put it in place of the draft-slug "blocked by" line of the drafts that
wait for it, since a published task never names a scratch file. `--blocked-by`
(once per blocker) encodes the dependency, and `--label ops` marks an ops task.
The title has no `Task:`.

```bash
node .loopwright/tracker/cli.mjs add-task <N> --title "<title>" --body-file draft-<slug>.md --blocked-by <ref>
```

Then reconcile the RFC text: §3's **Task breakdown** was written before the
review rounds changed which sub-issues there are. Rewrite it to the tasks
actually created, with their real references and edges, and write it:

```bash
node .loopwright/tracker/cli.mjs write <N> --body-file refined.md
```

The text is what `/execute-issue`'s planner reads: a stale breakdown misleads it.

Then register the set as section 2 of `/execute-issue` does, `text` included, with `node .loopwright/loop/cli.mjs ledger tasks --rfc <N> --input <file>`, and record who approved it, once per task: `node .loopwright/loop/cli.mjs ledger approval --rfc <N> --input <file>` with
`{ "task", "by", "who", "where" }`. `by` is `person`, `who` their GitHub login, not their name (a PR body may be public), and `where` their own words of approval. If the person told you to approve for them, `by` is `agent` and `where` quotes that instruction: a session
that may act alone is not that instruction.

`write` and `add-task` may leave the text in the repo. When
`git status --porcelain docs/rfcs` prints something: on the default branch,
`git switch -c feat/rfc-<N>-<slug>` first (`<slug>` is the name of the `docs/rfcs/<slug>` folder; never commit it there), commit that
folder alone, push it, and tell the person which branch they are on now. That is
the feature branch of the RFC, even with a single task. Nothing printed: skip.

## 5. Report

Complete the last spine task, then give the user: the link to the refined RFC,
the link to the architecture comment (or "no boundaries" if the phase found
none), the created sub-issues with their dependency edges, every residual
finding you parked, and which task is unblocked and ready for
`/execute-issue`.
