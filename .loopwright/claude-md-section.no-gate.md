## loopwright

This repo has the loopwright loop and no gate. In loopwright, "done" is a
mechanical verdict from configured checks, never the judgement of whoever
merges. Here nothing measures the code, so there is no verdict, and no verdict
is not a green one. Read `docs/loopwright/principles.md` for the opinions in
full and what each one refuses, and `docs/loopwright/loop-harness.md` for how
work flows from an RFC issue to a PR (the `/grill-rfc`, `/execute-issue`, and
`/babysit-pr` skills). Run `/onboard` before the first of them.

### Commands

Nothing here knows which commands check this repo until someone has said so.
Ask the loop, and run what it prints:

```bash
node .loopwright/loop/cli.mjs commands    # the commands that check this repo
node .loopwright/loop/cli.mjs shortcuts   # the shortcuts that are forbidden, and how this repo spells them
```

### Working on a PR

No `Quality gate` blocks a merge, and no hook checks a push. Every PR stays a
draft, and its description says why: no verdict was reached because there is
no gate. Run the commands above yourself, and put what you ran and what it
showed in the PR. Do not mark a PR ready, and do not call work done, on your
own word.

### Do not do these

The shortcuts that turn a build green without making the code correct are
forbidden here as anywhere, though nothing measures them: skipping or deleting
a failing test, writing a test with no assertion, silencing a type or lint
error, swallowing an error, and pushing with `--no-verify`. The `shortcuts`
command says how each one looks in this repo. Never post a `Quality gate`
status by hand.

When a gate exists, installing loopwright again replaces this section.
