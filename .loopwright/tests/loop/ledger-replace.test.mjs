import { beforeAll, describe, it, expect } from 'vitest';
import { CODER_DONE, SLOW, coderBrief, dispatchOf, eventsOf, registered, returns, reviewBrief, reviewDone, status, textOf, warm } from './ledger-support.mjs';

beforeAll(warm, SLOW);

const TWO = ['src/checkout/place.ts', 'src/checkout/totals.ts', 'src/catalog/list.ts'];

describe('a branch that touches two areas', () => {
  it('is not approved by the first area, and the reviewer of the second is dispatched without a reason', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1, { paths: TWO }));
    await returns(root, 'd1', CODER_DONE);
    await dispatchOf(root, reviewBrief(['d1'], { paths: ['src/checkout/place.ts'] }));
    await returns(root, 'd2', reviewDone());
    expect((await status(root)).tasks[0]).toMatchObject({ status: 'working', review: { approved: ['checkout'], toReview: ['catalog'], changes: [] } });
    const second = await dispatchOf(root, reviewBrief(['d1'], { paths: ['src/catalog/list.ts'] }));
    expect(second.code).toBe(0);
    await returns(root, 'd3', reviewDone());
    expect((await status(root)).tasks[0].status).toBe('approved');
    expect((await dispatchOf(root, reviewBrief(['d1'], { paths: ['src/catalog/list.ts'] }))).out).toMatch(/^REFUSED dispatch: the review of catalog for task #61 is approved and no code came since/);
  });
});

describe('a dispatch made again while its agent is gone', () => {
  it('replaces the one that is open: it is not open, holds no place, and an answer that comes late is refused', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    expect((await dispatchOf(root, coderBrief(1), '--reason', 'The session was killed.')).code).toBe(0);
    expect(eventsOf(root).at(-1)).toMatchObject({ id: 'd2', replaces: 'd1', reason: 'The session was killed.' });
    const [task] = (await status(root)).tasks;
    expect(task.open.map(({ dispatch }) => dispatch)).toEqual(['d2']);
    expect(task.rounds.map(({ dispatch, replacedBy }) => [dispatch, replacedBy])).toEqual([['d1', 'd2'], ['d2', null]]);
    const before = textOf(root);
    expect(await returns(root, 'd1', CODER_DONE)).toEqual({ code: 1, out: 'REFUSED return: d1 was replaced by d2: its work is not on record. If it is on the branch, a review has to judge it.' });
    expect(textOf(root)).toBe(before);
    expect((await returns(root, 'd2', CODER_DONE)).code).toBe(0);
    expect((await status(root)).tasks[0].status).toBe('working');
  });

  it('is repeated again when the second is gone too, and a review cannot name one that was replaced', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    await dispatchOf(root, coderBrief(1), '--reason', 'Gone.');
    await dispatchOf(root, coderBrief(1), '--reason', 'Gone again.');
    expect(eventsOf(root).slice(-2).map(({ replaces }) => replaces)).toEqual(['d1', 'd2']);
    const { out } = await dispatchOf(root, reviewBrief(['d1']));
    expect(out).toBe('REFUSED dispatch: reviews names d1, which has not come back done (it was replaced by d2)');
  });
});
