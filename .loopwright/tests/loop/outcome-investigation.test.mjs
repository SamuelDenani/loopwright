import { describe, it, expect } from 'vitest';
import { answerShape, checkOutcome } from '../../loop/lib/outcome.mjs';

const DONE = { outcome: 'done', evidence: [{ command: 'go test ./...', showed: 'FAIL TestTotal' }], notChecked: 'The browser.' };
const FOUND = { ...DONE, cause: { at: 'src/checkout/totals.go:41', what: 'The fee is taken twice.' }, reproduced: true, ruledOut: [{ alternative: 'A stale cache', check: 'Cleared it, same result.' }] };
const whatOf = (answer) => checkOutcome(answer, 'investigator').problems.map(({ what }) => what);
const without = (field) => Object.fromEntries(Object.entries(FOUND).filter(([key]) => key !== field));

describe('an investigation that comes back done', () => {
  it('passes with a cause, a reproduction and an alternative ruled out', () => {
    expect(whatOf(FOUND)).toEqual([]);
  });

  it.each([
    ['no cause', without('cause'), 'answer.cause is missing'],
    ['no line or event', { ...FOUND, cause: { what: 'The fee is taken twice.' } }, 'answer.cause.at is missing'],
    ['no say of what is wrong', { ...FOUND, cause: { at: 'src/checkout/totals.go:41' } }, 'answer.cause.what is missing'],
    ['a cause that says nothing', { ...FOUND, cause: { at: 'src/checkout/totals.go:41', what: '...' } }, 'answer.cause.what has no letter or digit: it says nothing'],
    ['no reproduction', without('reproduced'), 'answer.reproduced is missing'],
    ['no alternative ruled out', without('ruledOut'), 'answer.ruledOut is missing'],
    ['an empty list of alternatives', { ...FOUND, ruledOut: [] }, 'answer.ruledOut needs at least 1'],
    ['an alternative with no check', { ...FOUND, ruledOut: [{ alternative: 'A stale cache' }] }, 'answer.ruledOut[0].check is missing'],
  ])('is refused with %s, and the line names the part', (_, answer, what) => {
    expect(whatOf(answer)).toEqual([what]);
  });

  it('is refused when the failure was not reproduced, and the line sends it back as blocked', () => {
    const [what, ...more] = whatOf({ ...FOUND, reproduced: false });
    expect(more).toEqual([]);
    expect(what).toMatch(/^answer\.reproduced is false: .*what cannot be reproduced comes back blocked, with waitsFor saying what it waits for/);
  });

  it('names every missing part at once', () => {
    expect(whatOf({ ...DONE })).toEqual(['answer.cause is missing', 'answer.reproduced is missing', 'answer.ruledOut is missing']);
  });

  it('comes back blocked with what it waits for, whatever it could not reproduce', () => {
    expect(checkOutcome({ outcome: 'blocked', waitsFor: 'The production log of the failing request.' }, 'investigator').problems).toEqual([]);
  });

  it('is told, in the shape to answer in, that a failure not reproduced comes back blocked', () => {
    expect(answerShape('investigator')).toMatch(/reproduced has to be true.*blocked/);
  });
});
