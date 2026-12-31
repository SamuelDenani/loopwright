import { beforeAll, describe, it, expect } from 'vitest';
import { callLoop } from './support.mjs';
import { SLOW, warm, CODER_DONE, coderBrief, dispatchOf, eventsOf, registered, returns, reviewBrief, reviewDone, reviewed, status, textOf } from './ledger-support.mjs';

beforeAll(warm, SLOW);

const open = async () => {
  const root = await registered();
  await dispatchOf(root, coderBrief());
  return root;
};
/** What a return said when the ledger refused it, and whether the ledger is as it was. */
const refusedBy = async (root, answer, id = 'd1') => {
  const before = textOf(root);
  const { code, out } = await returns(root, id, answer);
  return { code, out, untouched: textOf(root) === before };
};
const refusal = (what) => ({ code: 1, out: expect.stringContaining(what), untouched: true });

describe('loop ledger return', () => {
  it('records the answer whole, with the commit of the worktree, and says how the dispatch came back', async () => {
    const root = await open();
    const { code, out } = await returns(root, 'd1', CODER_DONE);
    expect([code, out]).toEqual([0, 'recorded return of d1: done']);
    expect(eventsOf(root).at(-1)).toEqual({ type: 'return', at: '2026-01-02T03:04:05.000Z', dispatch: 'd1', answer: CODER_DONE, head: expect.stringMatching(/^[0-9a-f]{40}$/) });
  });

});

describe('a return that the ledger refuses, and leaves as it was', () => {
  it('is refused for a done that has no command and what it showed (A1)', async () => {
    const root = await open();
    expect(await refusedBy(root, { ...CODER_DONE, evidence: [] })).toEqual(refusal('answer.evidence needs at least 1'));
    expect(await refusedBy(root, { ...CODER_DONE, evidence: [{ command: 'go test ./...', showed: ' ' }] })).toEqual(refusal('answer.evidence[0].showed'));
  });

  it('is refused for an approved review that has no command for a criterion, or none at all (A1)', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief());
    await returns(root, 'd1', CODER_DONE);
    await dispatchOf(root, reviewBrief(['d1']));
    const nothing = { id: 'A1', met: true, ran: '', showed: 'ok' };
    expect(await refusedBy(root, reviewDone('approved', { criteria: [nothing] }), 'd2')).toEqual(refusal('answer.criteria[0].ran'));
    expect(await refusedBy(root, reviewDone('approved', { evidence: [] }), 'd2')).toEqual(refusal('answer.evidence needs at least 1'));
  });

});

describe('a return that the ledger refuses, for a block, a verdict, or a dispatch that is not there', () => {
  it('is refused for a block that does not say what it waits for (A4)', async () => {
    const root = await open();
    expect(await refusedBy(root, { outcome: 'blocked' })).toEqual(refusal('answer.waitsFor is missing'));
    expect((await returns(root, 'd1', { outcome: 'blocked', waitsFor: 'The API schema.' })).code).toBe(0);
  });

  it('is refused when a review is the answer to the dispatch that wrote the diff, in words that say so (A2)', async () => {
    const root = await open();
    const said = 'a verdict is not the answer of a coder: d1 is the dispatch that wrote the work, and the work is judged by a reviewer dispatch of its own that names it in reviews';
    expect(await refusedBy(root, reviewDone())).toEqual(refusal(said));
  });

  it('is refused for a dispatch that does not exist, and for one that already came back', async () => {
    const root = await open();
    const lost = await returns(root, 'd9', CODER_DONE);
    expect([lost.code, lost.out]).toEqual([1, 'REFUSED return: there is no dispatch d9; the ledger has d1']);
    await returns(root, 'd1', CODER_DONE);
    const again = await returns(root, 'd1', CODER_DONE);
    expect(again.code).toBe(1);
    expect(again.out).toBe('REFUSED return: d1 already came back (done, 2026-01-02T03:04:05.000Z): a dispatch returns once; the next work is a new dispatch');
  });

  it('does not take a name of Object for a dispatch', async () => {
    const root = await open();
    const { code, out } = await returns(root, 'constructor', CODER_DONE);
    expect([code, out]).toEqual([1, 'REFUSED return: there is no dispatch constructor; the ledger has d1']);
  });

  it('is usage, and not a refusal, with no --dispatch', async () => {
    const root = await open();
    const { code } = await callLoop(['ledger', 'return', '--rfc', '12', '--input', '-'], { root, stdin: 'x' });
    expect(code).toBe(2);
  });
});

describe('a review that is rejected and then approved (A7)', () => {
  it('keeps both rounds in the file and in status --json, in order, with the findings', async () => {
    const root = await registered();
    await reviewed(root, 'changes');
    await dispatchOf(root, coderBrief(1), '--reason', 'The review found a defect.');
    await returns(root, 'd3', { ...CODER_DONE, commits: ['def5678'] });
    await dispatchOf(root, reviewBrief(['d3']));
    await returns(root, 'd4', reviewDone());
    expect(eventsOf(root).filter(({ type }) => type === 'return').map(({ answer }) => answer.verdict)).toEqual([undefined, 'changes', undefined, 'approved']);
    const [task] = (await status(root)).tasks;
    expect(task.status).toBe('approved');
    expect(task.rounds.filter(({ role }) => role === 'reviewer').map(({ dispatch, verdict, findings }) => [dispatch, verdict, findings])).toEqual([
      ['d2', 'changes', ['Total can go negative.']],
      ['d4', 'approved', []],
    ]);
    expect(task.rounds.map(({ dispatch }) => dispatch)).toEqual(['d1', 'd2', 'd3', 'd4']);
  });
});
