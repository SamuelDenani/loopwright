/** `loop audit --rfc`: the persona gaps that reviews named, each one a persona to refresh. */
import { describe, it, expect } from 'vitest';
import { onboarded } from './brief-support.mjs';
import { events, forRfc, merged, taskOf } from './audit-rfc-support.mjs';
import { DONE, T, back, coder, reviewer } from './ledger-written.mjs';
import { lines } from './audit-support.mjs';

const answer = (personaGaps, extra = {}) => ({ ...DONE, verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: 'r', showed: 's' }, { id: 'A2', met: true, ran: 'r', showed: 's' }], personaGaps, ...extra });
const CENTS = { area: 'checkout', what: 'It does not say that a total is in cents.' };

/** Task 61 merged, with reviews that sent these answers. */
async function reviewed(...answers) {
  const root = await onboarded();
  const commit = merged(root, { 'src/checkout/ok.ts': 'export const ok = 1;\n' });
  events(root, [
    { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] },
    coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }),
    ...answers.flatMap((one, at) => [reviewer(`d${at + 2}`, 4 + at, ['d1']), back(`d${at + 2}`, 4 + at, one)]),
    { type: 'merged', at: T(9), task: 61, pr: 70, commit },
  ]);
  return root;
}

describe('the persona gaps of an RFC', () => {
  it('lists a gap with its area, its text and the review that found it, and the persona to refresh', async () => {
    const result = await forRfc(await reviewed(answer([CENTS])));
    expect(result.code).toBe(1);
    expect(lines(result)[0]).toBe('STALE persona-gap checkout: the persona does not say: It does not say that a total is in cents (found by the review d2 of #61). Fix: loop onboard refresh checkout');
  });

  it('lists a gap of a review that asked for changes too, and each gap once however many reviews found it', async () => {
    const second = { area: 'checkout', what: 'It does not name the fee file.' };
    const result = await forRfc(await reviewed(answer([CENTS, second]), answer([CENTS], { verdict: 'changes', findings: ['x'] })));
    expect(lines(result).filter((line) => line.startsWith('STALE persona-gap'))).toHaveLength(2);
  });

  it('says nothing when no review named a gap, and stays clean', async () => {
    const result = await forRfc(await reviewed(answer(undefined), answer([])));
    expect(result.code).toBe(0);
    expect(lines(result).filter((line) => !line.startsWith('NOTE merge'))).toEqual(['Nothing is stale in the map or the personas.', expect.stringContaining('RFC 12 adds up')]);
  });

  it('only notes a gap of an area that the map does not have, with no refresh to offer', async () => {
    const result = await forRfc(await reviewed(answer([{ area: 'shipping', what: 'It is not there.' }])));
    expect(result.code).toBe(0);
    expect(lines(result).filter((line) => line.includes('persona-gap'))).toEqual(['NOTE persona-gap shipping: a review named a gap in the persona of an area that the map does not have (It is not there).']);
  });
});
