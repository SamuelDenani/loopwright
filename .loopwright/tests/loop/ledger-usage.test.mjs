import { describe, it, expect } from 'vitest';
import { callLoop, makeRepo } from './support.mjs';
import { taskOf } from './ledger-support.mjs';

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

describe('the id of a task', () => {
  it.each([[1.5], ['t-3f'], [0]])('is refused, and is not a usage error, when it is %j', async (id) => {
    const { code, out } = await call(['ledger', 'tasks', '--rfc', '1', '--input', '-'], JSON.stringify({ base: 'main', tasks: [taskOf(id)] }));
    expect([code, out]).toEqual([1, 'REFUSED tasks: input.tasks[0].id must be a whole number above zero, or s- and hex digits, as the tracker prints it']);
  });
});
