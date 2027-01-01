/** The sentences of workers.md that the code cannot hold but that a review found missing, or that a mutation of the page did not change a test for. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { usageOf } from './workers-support.mjs';

const page = readFileSync(join(resolve(import.meta.dirname, '../..'), 'docs/loopwright/workers.md'), 'utf8');
const flat = page.replace(/\s+/g, ' ');

describe('what a person can do in a window', () => {
  it('talks to it while it works, and a word said after its answer is lost', () => {
    expect(flat).toMatch(/You can talk to a window while it works\./);
    expect(flat).toMatch(/After it has handed its answer in, a word said in its window is lost\./);
  });

  it('keeps the run folder as long as the worktree', () => {
    expect(flat).toMatch(/The run folder stays as long as the worktree does\./);
  });
});

describe('what the page says of the files, the third dispatch and the flag', () => {
  it('refuses a repo that tracks the settings file', () => {
    expect(flat).toMatch(/A repo that tracks that file is refused\./);
  });

  it('refuses a third dispatch after two that ended on the same work, until a ruling', () => {
    expect(flat).toMatch(/A third dispatch after two that ended on the same work is refused until you rule on it\./);
  });

  it('refuses `--reason` while the worker is live, and makes a flag good for one call and an argument of both skills', () => {
    expect(flat).toMatch(/A dispatch is not made again with `--reason` while its worker is live: wait for it, or end it\./);
    expect(flat).toMatch(/it is an argument of `\/execute-issue` and of `\/babysit-pr`, and it is for that one call, so the next one starts from the setting again/);
  });
});

describe('the way out of `unknown` and of `needs-person`', () => {
  it('names `--stopped`, with no list and no kill, and the commands that work whatever the setting says', async () => {
    expect(flat).toMatch(/close its window, and tell the loop with `worker end <dispatch> --rfc <N> --stopped "what you said"`\. That goes on with no list and no kill, and an answer file still refuses it\./);
    expect(flat).toMatch(/`status`, `wait`, `end`, `close` and `ledger return` work whatever the setting says: only `open` and `check` read it/);
  });

  it('says in the table what the leader does for each: `--told` until the state changes, and two waits for `unknown`', () => {
    expect(flat).toMatch(/\| `needs-person` \|[^|]*\| Tells you which window, then waits again with `--told`, until its state changes \|/);
    expect(flat).toMatch(/\| `unknown` \|[^|]*\| Waits\. It is never counted as dead\. After two waits that end with it, it tells you and stops waiting on that one \|/);
  });

  it('is held by the code: `end` takes `--stopped`, and `wait` takes `--told` (red until #69 has them)', async () => {
    const usage = await usageOf();
    expect([...usage.end.flags.keys()]).toContain('stopped');
    expect([...usage.wait.flags.keys()]).toContain('told');
  });
});

describe('what was only tested on a fake', () => {
  it('says "tested", and lists watching and talking to a window, and closing and listing sessions, among what only a real run settles', () => {
    expect(flat).toMatch(/It was tested on a fake Agentistics/);
    expect(flat).toMatch(/All of it was tested on a fake `agentop`/);
    expect(flat).not.toMatch(/\bproven on a fake/);
    expect(flat).toMatch(/Five things only a real run can settle/);
    expect(flat).toMatch(/- Watching a window and talking to it while it works/);
    expect(flat).toMatch(/- Closing a session and listing the sessions: `agentop session retire` and `agentop session list` were only run on the fake\./);
  });
});

describe('what the page says of the commands as they are built', () => {
  it('says that each line of `status` and `wait` ends with a command that goes to its folder, and that `ledger return` prints the line that closes', () => {
    expect(flat).toMatch(/gives the command last, as `cd <folder> && node \.loopwright\/loop\/cli\.mjs \.\.\.`, so that it works copied whole from any folder\. `ledger return` prints the line that closes the worker\./);
  });

  it('says that the session is asked to retire and ends a little later, and that `end` refuses before it kills', () => {
    expect(flat).toMatch(/the session is asked to retire, and it ends a little later/);
    expect(flat).toMatch(/`end` checks everything that can refuse before it kills anything, and if an answer arrived in the meantime it refuses and says to record it\./);
    expect(flat).toMatch(/no list and no kill, and an answer file still refuses it\./);
  });

  it('says what was run with a real Claude Code, in two parts, and that the real Agentistics was never run', () => {
    expect(flat).toMatch(/The real Agentistics was never run\. All of it was tested on a fake `agentop`/);
    expect(flat).toMatch(/On the final guard, 9 of 9 were refused and 5 of 5 passed/);
    expect(flat).toMatch(/One whole dispatch with one worker: `open`, a real session in the worktree that was given the prompt, its answer handed in with `worker return`, then `wait`, `ledger return` and `close`/);
    expect(flat).toMatch(/a row still listed after a good `close` is normal/);
  });
});

describe('the states that Agentistics does not show', () => {
  const onboarding = readFileSync(join(resolve(import.meta.dirname, '../..'), 'docs/loopwright/onboarding.md'), 'utf8').replace(/\s+/g, ' ');

  it('are in one line of the page: opened again in the worktree, never made again, and a returned one is closed', () => {
    expect(flat).toMatch(/`status` also lists what Agentistics does not show: `opening` \(its start was not confirmed[^)]*\) and `waiting` \(no room\) say to open the worker again in its worktree, never to make the dispatch again, and `returned` \(it came back and was not closed\) says to close it\. `wait` never waits for these/);
  });

  it('are in the `status` part of onboarding.md, with `wait` that comes back at once for them', () => {
    expect(onboarding).toMatch(/`status` lists, besides, three workers that Agentistics may not list: `opening` .*`worker open <d> --rfc <N>` again, in the worktree of the worker, which looks for its session first, and never a new dispatch\), `waiting` \(no room: the same line, later\) and `returned` .*the line is `worker close`\)\. `wait` prints them and never waits for them: when they are all that is left it comes back at once/);
  });

  it('are in the summary of the command', async () => {
    const { summary } = await import('../loop/commands/worker.mjs');
    expect(summary).toContain('status also lists a worker not confirmed as started, one that waits for room, and one that came back and is not closed');
  });
});
