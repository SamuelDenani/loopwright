/**
 * A2: an RFC of three tasks, a and b free and c blocked by a, on the fake agentop with real git worktrees and the
 * real CLI. The calls are the ones that section 4 of /execute-issue writes. The story is told once, and each test reads it.
 */
import { beforeAll, describe, it, expect } from 'vitest';
import { realpathSync } from 'node:fs';
import { SLOW } from './ledger-support.mjs';
import { follow, sessions } from './worker-flow-follow.mjs';
import { closeNote } from './worker-flow-support.mjs';

let flow;
beforeAll(async () => { flow = await follow(); }, SLOW);
const cwdOf = (call) => call.args[call.args.indexOf('--cwd') + 1];
const trees = () => [61, 62, 63].map((task) => realpathSync(flow.shop.trees[task]));

describe('the wave of an RFC with three tasks on workers (A2)', () => {
  it('starts the two free tasks and makes the third wait for the first', () => {
    expect(flow.seen.next).toMatch(/Start now:\n {2}#61 .*\n {2}#62 /);
    expect(flow.seen.next).toMatch(/Waits:\n {2}#63 [^\n]*\n {4}waits for #61/);
  });

  it('opens one worker in each of two worktrees, and a second in the first only when the first is closed', () => {
    expect([flow.seen.openA.code, flow.seen.openB.code]).toEqual([0, 0]);
    expect(flow.seen.second).toMatchObject({ code: 1 });
    expect(flow.seen.second.out).toMatch(/d1 is open in this worktree: one role at a time/);
    expect(flow.seen.startedBefore).toBe(2);
    expect(flow.seen.afterClose.out).toBe(`${flow.seen.a2} opened as session fake-3`);
  });

  it('puts each worker in the worktree of its task', () => {
    const [a, b, c] = trees();
    expect(sessions(flow.shop).map(cwdOf)).toEqual([a, b, a, c]);
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it('waits while they work, and says answered for each after it hands its answer in through `worker return`', () => {
    expect(flow.seen.waiting.out.split('\n').map((line) => line.split(',')[0])).toEqual(['d1 working', 'd2 working']);
    expect(flow.seen.waiting.out.split('\n')[1]).toMatch(/^d2 working, session fake-2: keep waiting: cd \S+ && node \.loopwright\/loop\/cli\.mjs worker wait --rfc 12$/);
    expect(flow.seen.returned.map(({ code }) => code)).toEqual([0, 0]);
    expect(flow.seen.answered.out.split('\n').map((line) => line.split(',')[0])).toEqual(['d1 answered', 'd2 answered']);
  });

  it('records each answer in its worktree, then closes it: the settings file is gone and the session retired', () => {
    const { shop } = flow;
    expect(flow.seen.recorded.map(({ out }) => out)).toEqual([`recorded return of d1: done\n${closeNote(shop, 61, 'd1')}`, `recorded return of d2: done\n${closeNote(shop, 62, 'd2')}`]);
    expect(flow.seen.closed.map(({ code }) => code)).toEqual([0, 0]);
    expect(flow.seen.closed.map(({ out }) => out)).toEqual(['fake-1', 'fake-2'].map((id, at) => `d${at + 1} closed: session ${id} asked to retire, and the settings file is gone. The run folder stays until the worktree goes.`));
    expect(flow.seen.settings).toEqual([false, false]);
    expect(flow.shop.fake.calls().filter(({ args }) => args[1] === 'retire').map(({ args }) => args[2])).toEqual(['fake-1', 'fake-2']);
  });

  it('starts the third task only after the merge of the first, in a worktree of its own', () => {
    expect(flow.seen.nextBefore).toMatch(/Nothing may start now\.[\s\S]*#63 [^\n]*\n {4}waits for #61/);
    expect(flow.seen.merged.code).toBe(0);
    expect(flow.seen.nextAfter).toMatch(/Start now:\n {2}#63 /);
    expect(flow.seen.openC.out).toBe(`${flow.seen.c1} opened as session fake-4`);
    expect(cwdOf(sessions(flow.shop).at(-1))).toBe(trees()[2]);
  });
});

describe('what the leader copies from the line of `wait`', () => {
  it('works as printed: the whole `cd <worktree> && ...` line of an answered worker names its worktree and its RFC, and records the return', () => {
    const wt = flow.shop.trees[61];
    const line = `d1 answered, session fake-1: record it in its worktree, where the ledger checks it: cd ${wt} && node .loopwright/loop/cli.mjs ledger return --dispatch d1 --input ${wt}/.loopwright/run/d1/answer.md --rfc 12`;
    expect(flow.seen.answered.out.split('\n')[0]).toBe(line);
    expect(flow.seen.copied.command).toBe(line.slice(line.indexOf(': cd ') + 2));
    expect(flow.seen.copied).toMatchObject({ code: 0, out: `recorded return of d1: done\n${closeNote(flow.shop, 61, 'd1')}` });
  });

  it('and the last line of its note closes the worker, as printed', () => {
    expect(flow.seen.closed[0]).toMatchObject({ code: 0 });
    expect(flow.seen.closed[0].out).toBe('d1 closed: session fake-1 asked to retire, and the settings file is gone. The run folder stays until the worktree goes.');
  });
});
