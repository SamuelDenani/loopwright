import { describe, it, expect } from 'vitest';
import { callLoop, makeRepo } from './support.mjs';

const call = (argv, stdin = '{}') => callLoop(argv, { root: makeRepo(), stdin });

describe('the arguments of loop ledger', () => {
  it.each([
    [['ledger', 'ruling', '--rfc', '1', '--reason', 'why', '--input', '-']],
    [['ledger', 'ruling', '--rfc', '1', '--json', '--input', '-']],
    [['ledger', 'tasks', '--rfc', '1', '--dispatch', 'd1', '--input', '-']],
    [['ledger', 'return', '--rfc', '1', '--input', '-']],
    [['ledger', 'ruling', '--rfc', '0', '--input', '-']],
    [['ledger', 'ruling', '--rfc', '1', '--nope', '--input', '-']],
  ])('is usage, and not a refusal, for %j', async (argv) => {
    const { code, out } = await call(argv);
    expect(code).toBe(2);
    expect(out).toMatch(/^loop ledger </);
  });

  it('says in its help that dispatch and return run in the worktree of the task, and what a fix is for', async () => {
    const { out } = await call(['ledger']);
    expect(out).toContain('dispatch and return run in the worktree of the task, because head is the commit of the folder where they run');
    expect(out).toContain('a fix is only for what belongs to no step: the fix of a finding in a step is a new coder dispatch with the same step');
  });
});
