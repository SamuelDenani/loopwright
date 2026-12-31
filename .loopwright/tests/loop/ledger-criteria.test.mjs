import { beforeAll, describe, it, expect } from 'vitest';
import { A1, A2, CODER_DONE, SLOW, coderBrief, dispatchOf, eventsOf, registered, returns, reviewBrief, reviewDone, textOf, warm } from './ledger-support.mjs';

beforeAll(warm, SLOW);

const MET = (id) => ({ id, met: true, ran: `npm test -- ${id}`, showed: 'ok' });
const asked = async (extra = {}) => {
  const root = await registered();
  await dispatchOf(root, coderBrief());
  await returns(root, 'd1', CODER_DONE);
  await dispatchOf(root, reviewBrief(['d1'], { criteria: [A1, A2], ...extra }));
  return root;
};
const refusedBy = async (root, answer) => {
  const before = textOf(root);
  const { code, out } = await returns(root, 'd2', answer);
  return { code, out, untouched: textOf(root) === before };
};

describe('a review comes back with an answer for each criterion of its own brief', () => {
  it('is recorded when it answers each one, and only those', async () => {
    const root = await asked();
    const { code } = await returns(root, 'd2', reviewDone('approved', { criteria: [MET('A2'), MET('A1')] }));
    expect(code).toBe(0);
    expect(eventsOf(root).at(-1).answer.criteria.map(({ id }) => id)).toEqual(['A2', 'A1']);
  });

  it('is refused for an approval that leaves one out, and the criterion is named (A1)', async () => {
    const root = await asked();
    expect(await refusedBy(root, reviewDone('approved', { criteria: [MET('A1')] }))).toEqual({
      code: 1, out: 'REFUSED return: criterion A2 has no answer: the brief of d2 has A1, A2, and a review answers every one of them, whatever its verdict', untouched: true,
    });
  });

  it('is refused for changes that leave one out, since the verdict does not excuse a criterion', async () => {
    const root = await asked();
    const unmet = { id: 'A1', met: false, ran: 'npm test', showed: 'FAIL' };
    const { out, untouched } = await refusedBy(root, reviewDone('changes', { criteria: [unmet] }));
    expect(out).toContain('criterion A2 has no answer');
    expect(untouched).toBe(true);
  });

  it('is refused for a review of a step as much as for one of the branch', async () => {
    const root = await asked({ scope: 'step' });
    expect((await refusedBy(root, reviewDone('approved', { criteria: [MET('A2')] }))).out).toContain('criterion A1 has no answer');
  });

  it('names every criterion that is left out, all in one refusal', async () => {
    const root = await asked();
    const { out } = await refusedBy(root, reviewDone('changes', { findings: ['x'], criteria: [{ ...MET('A1'), id: 'A9' }] }));
    expect(out.split('\n')).toEqual([
      expect.stringContaining('criterion A1 has no answer'),
      expect.stringContaining('criterion A2 has no answer'),
      'REFUSED return: criterion A9 is answered, and it is not in the brief of d2, which has A1, A2',
    ]);
  });
});

describe('a review that answers what it was not asked, or twice', () => {
  it('is refused for a criterion that is answered twice', async () => {
    const root = await asked();
    const { out, untouched } = await refusedBy(root, reviewDone('approved', { criteria: [MET('A1'), MET('A2'), MET('A1')] }));
    expect([out, untouched]).toEqual(['REFUSED return: criterion A1 is answered twice', true]);
  });

  it('asks nothing of a review that did not come back done, or of work that is not a review', async () => {
    const root = await asked();
    expect((await returns(root, 'd2', { outcome: 'blocked', waitsFor: 'The API schema.' })).code).toBe(0);
    expect((await returns(root, 'd1', CODER_DONE)).out).toContain('already came back');
  });
});
