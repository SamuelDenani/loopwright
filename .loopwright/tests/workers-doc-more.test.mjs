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
    expect(flat).toMatch(/close its window, and tell the loop with `worker end <dispatch> --rfc <N> --stopped "what you said"`\. That goes on with no list and no kill\./);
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
    expect(flat).toMatch(/Everything else was tested on a fake `agentop`/);
    expect(flat).not.toMatch(/\bproven on a fake/);
    expect(flat).toMatch(/Five things only a real run can settle/);
    expect(flat).toMatch(/- Watching a window and talking to it while it works/);
    expect(flat).toMatch(/- Closing a session and listing the sessions: `agentop session retire` and `agentop session list` were only run on the fake\./);
  });
});
