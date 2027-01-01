# Workers: the specialists as visible sessions

Today the coordinator opens each specialist (planner, coder, reviewer, investigator) as a subagent, inside its own session. In worker mode it opens an Agentistics session instead: a window of its own that you can watch, read and talk to. The persona, the brief, the method, the gate and the merge rule are the same either way.

It is experimental and Claude Code only. The opinion behind it is T3 in [principles.md](principles.md), and the flow it serves is in [loop-harness.md](loop-harness.md). It was tested on a fake Agentistics, with a real Claude Code as the worker, and never on a real Agentistics: see "What was never run on a real one".

## When it is on

A session that Agentistics opened uses workers by itself: it sets `AGENTOP_MANAGED_ID`, and the loop reads that. The flag wins, then the user file, then a session that Agentistics opened, then subagent. A plain Claude Code session stays on subagents. A project file may not set it, because a cloned repo must not decide to open sessions on somebody's machine. It is independent of the tracker: issues with workers and the board with subagents are both fine.

Opening the session from Agentistics is your standing yes to open workers for tasks you approved. The loop does not ask again for each session.

To turn it off for good, put this in `~/.loopwright/config.yml`:

```yaml
workers:
  provider: subagent
```

The flag is for one call: it is an argument of `/execute-issue` and of `/babysit-pr`, and it is for that one call, so the next one starts from the setting again: `--workers subagent` turns it off for one call, and `--workers agentistics` turns it on in a session that Agentistics did not open. It needs:

- `agentop` on the PATH, at an Agentistics version in the range the code states: from 2.269.0 up to, not including, 3.0.0. Below 2.275.0 the code was read and compared, not run.
- A Claude Code session that Agentistics opened, so that it can file the workers under it. That session is the leader.
- A linked worktree for each task, on the task's branch, with `npm ci --prefix .loopwright` done in it. Agentistics refuses a worker in the main checkout.
- A task whose text a person approved. Both openers refuse one without it.

`node .loopwright/loop/cli.mjs worker check` says which opener is set, and why, and whether this machine can use it. Chosen and not possible stops before anything opens, says which of the four reasons it is, and names `--workers subagent`. The loop never changes opener by itself.

## What you see

One window per dispatch, named after the specialist, the task, the step and the dispatch, such as `Vera · coder · #61 step 2 · d14`. A planner, a coder for step 2 and the reviewer of step 2 are three windows, one after the other. A fix is a new one.

You can talk to a window while it works. What you ask outside the brief goes in its answer as `toldByPerson`, and the coordinator records it as a ruling. If it changes a criterion, the task's text changes and you approve it again before the next dispatch. After it has handed its answer in, a word said in its window is lost.

A window that waits for an approval is for you: the coordinator tells you which one, and never answers for you. The worker runs with the permission mode of the leader. The loop never raises it.

## What the loop writes, and what it refuses

In the task's worktree, both kept out of git:

- `.loopwright/run/<dispatch>/` has the prompt, the answer and, for a worker that ended, the patch of what it had not committed. The run folder stays as long as the worktree does.
- `.claude/settings.local.json` runs the session as the specialist, denies it the `Agent` tool (and `Edit`, `Write` and `NotebookEdit` for a reviewer) and adds the guard as a hook. A repo that tracks that file is refused.

The worker hands in its answer with `loop worker return`, which checks its shape and keeps it once. It never writes to the ledger or to the tracker: the coordinator records it, where the ledger checks it, and then checks the work itself.

The coordinator opens each dispatch with `loop worker open`, then looks with `loop worker wait` and `loop worker status`. For a worker that stopped it runs `loop worker ask` or `loop worker end`, and `loop worker close` once the answer is recorded. Each line of `status` and `wait` says what to do in words, and then gives the command last, as `cd <folder> && node .loopwright/loop/cli.mjs ...`, so that it works copied whole from any folder. `ledger return` prints the line that closes the worker. The hook of the guard is `loop worker guard`. [onboarding.md](onboarding.md) has each command.

The guard refuses what would make a worker start sessions or write outside its answer: an `agentop` command other than `session list`, `run` and `heavy`, the writing commands of `gh issue` and `gh pr`, the writing tools of the board, a `handback` message, the `Agent` tool, and the loop and tracker commands that are the leader's. It refuses a call it cannot read. It stops drift, not intent: a command built from variables gets through.

## When a worker does not answer

`worker status` crosses the answer file with what Agentistics lists, and `worker wait` comes back as soon as one worker needs the leader.

| State | How it is known | What the leader does |
|---|---|---|
| `answered` | A valid answer file, whatever the session does | Records it (the ledger checks it), then closes the worker: the session is asked to retire, and it ends a little later |
| `working` | Listed and active, or just opened | Waits |
| `needs-person` | The session waits for an approval | Tells you which window, then waits again with `--told`, until its state changes |
| `silent` | The turn is over and there is no answer | Asks once for it. The second time it is `ended` |
| `ended` | The session exited, or is gone from a list that could be read | Saves uncommitted work as a patch, puts the worktree back on its last commit, opens a new dispatch that says what is there |
| `lost` | Agentistics lost track of it | The same, after it confirms that the session is not running |
| `unknown` | The list could not be read | Waits. It is never counted as dead. After two waits that end with it, it tells you and stops waiting on that one |

`status` also lists what Agentistics does not show: `opening` (its start was not confirmed, for example because the leader was lost) and `waiting` (no room) say to open the worker again in its worktree, never to make the dispatch again, and `returned` (it came back and was not closed) says to close it. `wait` never waits for these, and a fresh coordinator follows the line.

`end` checks everything that can refuse before it kills anything, and if an answer arrived in the meantime it refuses and says to record it. A third dispatch after two that ended on the same work is refused until you rule on it. A dispatch is not made again with `--reason` while its worker is live: wait for it, or end it.

## When Agentistics goes off

Answers still arrive, because they are files. Nothing new opens: the message says so and names `--workers subagent`. Once what was running is `answered` or `ended`, carry on with `/execute-issue <RFC> --workers subagent`. The ledger, the branch and the brief are the same, so nothing starts over. Going the other way is the same.

A worker that stays `unknown` because Agentistics is off has a way out: close its window, and tell the loop with `worker end <dispatch> --rfc <N> --stopped "what you said"`. That goes on with no list and no kill, and an answer file still refuses it. `status`, `wait`, `end`, `close` and `ledger return` work whatever the setting says: only `open` and `check` read it.

## Try it on a real install

Use a throwaway task of a repo that is onboarded, from a Claude Code session that Agentistics opened.

```bash
node .loopwright/loop/cli.mjs worker check --workers agentistics
node .loopwright/loop/cli.mjs worker status --rfc <rfc>
```

1. Run `check` with no flag. It prints the version it found. If it refuses, its message says what to fix.
2. Run `/execute-issue <task>` on a task with a small plan. Watch for a window per dispatch, with the name above.
3. During a dispatch, run `status`. Talk to a window and see that the answer carries what you said.
4. At the end you should have a draft PR whose body shows who approved the task and who accepted the plan.
5. Undo it with `--workers subagent`, or `workers.provider: subagent` in the user file. The worktree and the run folder go with the task.

If anything differs from this page, please open an issue and say what Agentistics answered.

## What was never run on a real one

The real Agentistics was never run. All of it was tested on a fake `agentop`, built from the public source of Agentistics 2.275.0. With a real Claude Code (2.1.352, `claude -p`) against that fake and a fake Agentistics tool server, two things were run:

- The guard, twice. The first time, of 13 calls the 8 that it should refuse were refused with their reason shown to the model, and the 5 that it should allow passed. On the final guard, 9 of 9 were refused and 5 of 5 passed. With a guard that cannot start, all 13 were blocked.
- One whole dispatch with one worker: `open`, a real session in the worktree that was given the prompt, its answer handed in with `worker return`, then `wait`, `ledger return` and `close`. Nothing of ours ended up in its commit, and `git status` was clean.

Detection itself, `AGENTOP_MANAGED_ID` in a real session, was not seen either. One task from plan to draft PR has not yet been run on a real machine with Agentistics, and until it is, the mode is not announced. Five things only a real run can settle:

- That a session that Agentistics opened honours the specialist in its local settings. A plain Claude Code session did: it ran as the coder, and the `Agent` tool was not offered. One that Agentistics opened was not seen. If it does not, the specialist's text goes at the top of the prompt, and the deny list alone keeps a reviewer from writing.
- That the deny list and the guard hold when the leader runs with no permission prompts.
- What each session costs in tokens before its first useful step. A task of three steps opens about eight.
- Watching a window and talking to it while it works, and what happens to a word said after its answer.
- Closing a session and listing the sessions: `agentop session retire` and `agentop session list` were only run on the fake. Agentistics only files the request to retire, so a row still listed after a good `close` is normal.
