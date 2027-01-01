import { beforeAll, describe, it, expect } from 'vitest';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { RFC, SLOW, coderBrief, dispatchOf, ledger, textOf, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { AT, OUTCOMES, SESSION, asLeader, giveBack, leaderWith, openedShop, recordReturn } from './worker-answer-support.mjs';
import { END, EXITED, leaveWork, treeNow } from './worker-end-support.mjs';
import { open, runOf, settingsOf, workerEvents } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

describe('the round of a worker that answers', () => {
  it('opens, hands in, is waited for, is recorded and is closed, and the leader never needed the worker to write to the ledger', async () => {
    const shop = await openedShop();
    const clock = { clock: () => AT + 300_000, sleep: async () => { await giveBack(shop, OUTCOMES.done); } };
    const waited = await leaderWith(shop, ['wait', '--rfc', String(RFC), '--timeout', '60'], clock);
    expect(waited.out).toContain('d1 answered');
    expect(waited.out).toContain(`ledger return --dispatch d1 --input ${realpathSync(shop.wt)}/.loopwright/run/d1/answer.md --rfc ${RFC}`);
    expect((await recordReturn(shop)).out).toContain('recorded return of d1: done');
    expect((await asLeader(shop, ['close', 'd1', '--rfc', String(RFC)])).code).toBe(0);
    expect(workerEvents(shop).map(({ state }) => state)).toEqual(['opening', 'opened', 'closed']);
    expect(existsSync(settingsOf(shop))).toBe(false);
    expect(existsSync(join(runOf(shop), 'answer.md'))).toBe(true);
  });
});

/** A worker that died with work in the worktree, ended, and the same work opened again. */
async function lostOne(shop, id, restart) {
  leaveWork(shop.wt, id);
  shop.fake.set({ states: { [`fake-${restart}`]: EXITED } });
  expect((await asLeader(shop, ['end', id, '--rfc', String(RFC)])).code).toBe(0);
}

describe('the round of a worker that dies', () => {
  it('ends, and the next dispatch of the same work opens with the facts in its prompt and the lost work in its patch', async () => {
    const shop = await openedShop();
    leaveWork(shop.wt);
    const lost = treeNow(shop.wt);
    shop.fake.set({ states: { [SESSION]: EXITED } });
    expect((await asLeader(shop, END)).code).toBe(0);
    const next = JSON.parse((await dispatchOf(shop.root, coderBrief(1), '--json')).out);
    expect(next.id).toBe('d2');
    expect((await open(shop, 'd2')).out).toBe('d2 opened as session fake-2');
    const prompt = readFileSync(join(runOf(shop, 'd2'), 'prompt.md'), 'utf8');
    expect(prompt).toContain('d1 ended without an answer');
    expect(prompt).toContain(join(runOf(shop, 'd1'), 'left.patch'));
    git(shop.wt, 'apply', join(runOf(shop, 'd1'), 'left.patch'));
    expect(treeNow(shop.wt)).toBe(lost);
  });

  it('stops the work when two end on it: the third is refused until the author rules on the last', async () => {
    const shop = await openedShop();
    await lostOne(shop, 'd1', 1);
    await dispatchOf(shop.root, coderBrief(1));
    await open(shop, 'd2');
    await lostOne(shop, 'd2', 2);
    const before = textOf(shop.root);
    const third = await dispatchOf(shop.root, coderBrief(1));
    expect(third.code).toBe(1);
    expect(third.out).toContain('d1 and d2 ended without an answer on this work');
    expect(textOf(shop.root)).toBe(before);
    const ruling = { question: 'Two workers ended on step 1.', decision: 'Split the step.', by: 'author', costIfWrong: 'A third lost worker.', dispatch: 'd2' };
    expect((await ledger(shop.root, 'ruling', ruling)).code).toBe(0);
    expect((await dispatchOf(shop.root, coderBrief(1))).code).toBe(0);
  });
});
