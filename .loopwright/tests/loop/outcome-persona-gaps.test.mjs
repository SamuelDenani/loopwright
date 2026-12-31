/** `personaGaps` in a reviewer's `done`: what a persona does not say that would have changed what the review found. */
import { describe, it, expect } from 'vitest';
import { answerShape, checkOutcome } from '../../loop/lib/outcome.mjs';

const REVIEW = { outcome: 'done', evidence: [{ command: 'go test ./...', showed: 'ok' }], notChecked: 'The browser.', verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: 'r', showed: 's' }] };
const whatOf = (answer, role = 'reviewer') => checkOutcome(answer, role).problems.map(({ what }) => what);
const GAP = { area: 'checkout', what: 'It does not say that a total is in cents.' };

describe('personaGaps of a review', () => {
  it('is optional, and a review with none passes as before', () => {
    expect(whatOf(REVIEW)).toEqual([]);
    expect(whatOf({ ...REVIEW, personaGaps: [] })).toEqual([]);
  });

  it('takes each gap with the area and what the persona does not say', () => {
    expect(whatOf({ ...REVIEW, personaGaps: [GAP, { area: 'catalog', what: 'It does not name the price file.' }] })).toEqual([]);
  });

  it.each([
    ['a gap with no area', { ...REVIEW, personaGaps: [{ what: GAP.what }] }, 'answer.personaGaps[0].area is missing'],
    ['a gap with no text', { ...REVIEW, personaGaps: [{ area: 'checkout' }] }, 'answer.personaGaps[0].what is missing'],
    ['gaps that are not a list', { ...REVIEW, personaGaps: GAP }, 'answer.personaGaps must be a list'],
    ['a gap with a key of its own', { ...REVIEW, personaGaps: [{ ...GAP, fix: 'x' }] }, expect.stringContaining('fix')],
  ])('is refused with %s, and the line names the part', (_, answer, what) => {
    expect(whatOf(answer)).toEqual([what]);
  });

  it('is for a reviewer: a coder that sends it is refused by name', () => {
    const coder = { outcome: 'done', evidence: REVIEW.evidence, notChecked: 'n', commits: ['abc'], personaGaps: [GAP] };
    expect(whatOf(coder, 'coder')).toEqual([expect.stringContaining('personaGaps')]);
  });

  it('is told to a reviewer in the shape to answer in, as optional, and to nobody else', () => {
    expect(answerShape('reviewer')).toContain('personaGaps is optional');
    for (const role of ['planner', 'coder', 'investigator']) expect(answerShape(role)).not.toContain('personaGaps');
  });
});
