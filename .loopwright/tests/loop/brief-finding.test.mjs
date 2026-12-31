import { describe, it, expect } from 'vitest';
import { checkBrief } from '../../loop/lib/brief.mjs';
import { MAP, TRACKED, briefOf, problemsOf, promptFor, without } from './brief-support.mjs';

const check = (input) => checkBrief(input, { map: MAP, tracked: TRACKED });
const STEP = { n: 2, of: 3, text: 'Take the card off the total.' };
const FINDING = 'TestTotal fails with a gift card';
const CAUSE = { at: 'src/checkout/totals.ts:12', what: 'The card is taken off twice.' };
const asFix = (fields) => ({ ...without(briefOf('coder'), 'step'), fix: 'Take the card off once.', ...fields });
const asStep = (fields) => briefOf('coder', fields);

describe('the finding of a coder brief', () => {
  it('is needed with a fix, and is named in the line', () => {
    expect(problemsOf(check(asFix({})))).toEqual([expect.stringMatching(/brief\.finding is missing.*a fix names the finding.*one line/)]);
    expect(check(asFix({ finding: FINDING }))).toMatchObject({ problems: [], brief: { fix: 'Take the card off once.', finding: FINDING } });
  });

  it('is there or not with a step', () => {
    expect(check(asStep({}))).toMatchObject({ problems: [] });
    expect(check(asStep({ finding: FINDING }))).toMatchObject({ problems: [], brief: { finding: FINDING } });
  });

  it('is one line, and is no field of another role', () => {
    expect(problemsOf(check(asFix({ finding: 'a\nb' })))).toEqual(['brief.finding must be one line']);
    expect(problemsOf(check(briefOf('reviewer', { finding: FINDING })))).toEqual(['brief: unknown field "finding"']);
  });
});

describe('the cause of a coder brief', () => {
  it('is given as it is, with the finding it is the cause of', () => {
    expect(check(asFix({ finding: FINDING, cause: CAUSE }))).toMatchObject({ problems: [], brief: { cause: CAUSE } });
  });

  it('is given by reference, as the id of an investigation', () => {
    expect(check(asFix({ finding: FINDING, investigation: 'd4' }))).toMatchObject({ problems: [], brief: { investigation: 'd4' } });
  });

  it('is never both, and the line says so', () => {
    expect(problemsOf(check(asFix({ finding: FINDING, cause: CAUSE, investigation: 'd4' })))).toEqual([expect.stringMatching(/investigation or cause.*never both/)]);
  });

  it.each([['cause', CAUSE], ['investigation', 'd4']])('needs a finding: a %s of nothing is refused', (field, value) => {
    expect(problemsOf(check(asStep({ [field]: value })))).toEqual([expect.stringMatching(new RegExp(`brief\\.finding is missing.*${field}`))]);
  });

  it('has both parts, at and what, in one line each', () => {
    expect(problemsOf(check(asFix({ finding: FINDING, cause: { at: CAUSE.at } })))).toEqual(['brief.cause.what is missing']);
    expect(problemsOf(check(asFix({ finding: FINDING, cause: { at: 'a\nb', what: 'x' } })))).toEqual(['brief.cause.at must be one line']);
  });

  it('is no field of another role', () => {
    expect(problemsOf(check(briefOf('investigator', { finding: FINDING, cause: CAUSE })))).toEqual(['brief: unknown field "finding"', 'brief: unknown field "cause"']);
  });
});

describe('a finding or a cause with no letter or digit', () => {
  it.each(['...', ' - ', '?!'])('is refused, since it says nothing and would match every other such line: %j', (what) => {
    const says = `has no letter or digit: it says nothing`;
    expect(problemsOf(check(asFix({ finding: what })))).toEqual([`brief.finding ${says}`]);
    expect(problemsOf(check(asFix({ finding: [FINDING, what] })))).toEqual([`brief.finding[1] ${says}`]);
    expect(problemsOf(check(asFix({ finding: FINDING, cause: { at: CAUSE.at, what } })))).toEqual([`brief.cause.what ${says}`]);
  });

  it('is kept when it has a digit or a letter of any script', () => {
    expect(check(asFix({ finding: ['404', 'falha: 総額'] }))).toMatchObject({ problems: [] });
  });
});

describe('the prompt of a coder who has a finding', () => {
  it('names the finding and the cause that the brief gave, each on one line', () => {
    const text = promptFor('coder', { step: undefined, fix: 'Take the card off once.', finding: FINDING, cause: CAUSE });
    expect(text).toContain(`Finding: ${FINDING}`);
    expect(text).toContain('Cause: src/checkout/totals.ts:12: The card is taken off twice.');
  });

  it('has neither line when the brief has neither', () => {
    expect(promptFor('coder')).not.toMatch(/^(Finding|Cause):/m);
  });
});

describe('a finding that is a list of lines', () => {
  const LIST = ['src/pay.go: the card is taken off twice', 'TestTotal fails with a gift card'];

  it('is kept as the list, in a fix and in a step', () => {
    expect(check(asFix({ finding: LIST }))).toMatchObject({ problems: [], brief: { finding: LIST } });
    expect(check(asStep({ finding: LIST }))).toMatchObject({ problems: [], brief: { finding: LIST } });
  });

  it('has at least one line, each of them one line, and none twice by the words of the ledger', () => {
    expect(problemsOf(check(asFix({ finding: [] })))).toEqual(['brief.finding needs at least 1']);
    expect(problemsOf(check(asFix({ finding: ['a\nb'] })))).toEqual(['brief.finding[0] must be one line']);
    expect(problemsOf(check(asFix({ finding: [LIST[0], LIST[0].toUpperCase().concat('.')] })))).toEqual([expect.stringMatching(/brief\.finding: .* is there twice/)]);
  });

  it('is named line by line in the prompt, and one line as before', () => {
    const text = promptFor('coder', { step: undefined, fix: 'Take the card off once.', finding: LIST });
    expect(text).toContain(`Findings:\n- ${LIST[0]}\n- ${LIST[1]}`);
    expect(promptFor('coder', { step: undefined, fix: 'x', finding: [LIST[0]] })).toContain(`Finding: ${LIST[0]}`);
  });
});
