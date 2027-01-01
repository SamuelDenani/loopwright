## loopwright

This repo has the loopwright loop and no gate. In loopwright, "done" is a
mechanical verdict from configured checks, never the judgement of whoever
merges. Here nothing measures the code, so there is no verdict, and no verdict
is not a green one. Read `docs/loopwright/principles.md` for the opinions in
full and what each one refuses, and `docs/loopwright/loop-harness.md` for how
work flows from an RFC to a PR (the `/grill-rfc`, `/execute-issue`, and
`/babysit-pr` skills), and `docs/loopwright/tracker.md` for where RFCs and tasks
live. Run `/onboard` before the first `/grill-rfc` or
`/execute-issue`, which check that it was done and stop if it was not:
`docs/loopwright/onboarding.md` says how, and lists every `loop` command.

### Commands

Nothing here knows which commands check this repo until someone has said so.
Ask the loop, and run what it prints:

```bash
node .loopwright/loop/cli.mjs commands    # what this repo runs to check itself
node .loopwright/loop/cli.mjs shortcuts   # the forbidden acts, as spelled here
```

If `commands` says that no command is known, run the one that the step, the
brief or the persona names, never one from habit. If none of them names a
command to run the test with, stop and ask for it: never commit code that
nothing ran. If `shortcuts` says that no spelling is known, go by the acts, in
this language's own terms.

### Working on a PR

No `Quality gate` blocks a merge, and no hook checks a push. Every PR stays a
draft, and its description says why: no verdict was reached because there is
no gate. Run the commands above yourself, and put what you ran and what it
showed in the PR. Do not mark a PR ready, and do not call work done, on your
own word.

### Do not do these

A green build is earned. Seven acts buy one instead, and none of them is ever a
way out. Nothing measures them here, so they are forbidden all the more:

- skipping a test
- focusing a test, so that the others do not run
- writing a test with no assertion, or with one that cannot fail
- hiding code from the coverage
- silencing the type checker
- silencing the linter inline
- swallowing an error

`node .loopwright/loop/cli.mjs shortcuts` prints how this repo spells each one,
as far as anyone has said.

Also forbidden:

- deleting a failing test instead of fixing it
- posting a `Quality gate` status by hand

When a gate exists, installing loopwright again replaces this section.
