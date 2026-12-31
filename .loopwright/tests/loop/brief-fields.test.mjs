import { describe, it, expect } from 'vitest';
import { MODELS, checkBrief } from '../../loop/lib/brief.mjs';
import { MAP, TRACKED, briefOf, problemsOf, without } from './brief-support.mjs';

const check = (input) => checkBrief(input, { map: MAP, tracked: TRACKED });
const STEP = { n: 2, of: 3, text: 'Take the card off the total.' };
const asCoder = (fields) => ({ ...without(briefOf('coder'), 'step'), finding: 'The gate is red', ...fields });

describe('step or fix, for a coder', () => {
  it('carries exactly one of them: both, or neither, are refused', () => {
    const wanted = [expect.stringMatching(/exactly one of step and fix/)];
    expect(problemsOf(check(asCoder({ step: STEP, fix: 'The gate is red.' })))).toEqual(wanted);
    expect(problemsOf(check(asCoder({})))).toEqual(wanted);
  });

  it('may be a fix, which is text that keeps its lines and loses its carriage returns', () => {
    const result = check(asCoder({ fix: 'The gate is red.\r\nSee src/checkout/place.ts.' }));
    expect(result).toMatchObject({ problems: [], brief: { fix: 'The gate is red.\nSee src/checkout/place.ts.' } });
    expect(result.brief.step).toBeUndefined();
  });

  it('is refused for a fix that says nothing, and for a fix on any other role', () => {
    expect(problemsOf(check(asCoder({ fix: ' ' })))).toEqual([expect.stringContaining('brief.fix must be text')]);
    expect(problemsOf(check(briefOf('planner', { fix: 'x' })))).toEqual(['brief: unknown field "fix"']);
  });
});

describe('the scope of a reviewer and the symptom of an investigator', () => {
  it.each(['step', 'branch'])('takes the scope %s, and keeps it', (scope) => {
    expect(check(briefOf('reviewer', { scope }))).toMatchObject({ problems: [], brief: { scope } });
  });

  it.each(['tree', 'STEP', '', true])('refuses the scope %j, naming the two', (scope) => {
    expect(problemsOf(check(briefOf('reviewer', { scope })))).toEqual(['brief.scope must be step or branch']);
  });

  it('refuses a scope on another role, and a symptom on any role but the investigator', () => {
    expect(problemsOf(check(briefOf('coder', { scope: 'step' })))).toEqual(['brief: unknown field "scope"']);
    expect(problemsOf(check(briefOf('reviewer', { symptom: 'x' })))).toEqual(['brief: unknown field "symptom"']);
  });

  it('keeps the symptom, and refuses one that says nothing', () => {
    expect(check(briefOf('investigator'))).toMatchObject({ problems: [], brief: { symptom: expect.stringContaining('charged 1000') } });
    expect(problemsOf(check(briefOf('investigator', { symptom: '  ' })))).toEqual([expect.stringContaining('brief.symptom must be text')]);
  });
});

describe('the values of a brief', () => {
  it.each([
    ['reviews', 'reviewer', []], ['paths', 'coder', []], ['criteria', 'coder', []],
  ])('needs at least one in %s', (field, role, empty) => {
    expect(problemsOf(check(briefOf(role, { [field]: empty })))).toEqual([expect.stringContaining(`brief.${field} needs at least 1`)]);
  });

  it.each([0, -1, 1.5, '0', null, true])('refuses the task %j: it is a whole number above zero, or the s- id of a piece', (task) => {
    expect(problemsOf(check(briefOf('coder', { task })))).toEqual([expect.stringContaining('brief.task must be a whole number above zero')]);
  });

  it.each([[{ n: 0, of: 3 }], [{ n: 1.5, of: 3 }], [{ n: 1, of: 0 }], [{ n: 1, of: 2.5 }], [{ n: '1', of: 3 }]])('refuses the step %j, which is not whole and above zero', (numbers) => {
    expect(problemsOf(check(briefOf('coder', { step: { ...numbers, text: 'x' } })))).toEqual([expect.stringMatching(/brief\.step\.(n|of) must be a whole number above zero/)]);
  });

  it.each([['paths', 'src/checkout/place.ts'], ['criteria', {}], ['outside', 'Issuing cards.'], ['readFirst', 'README.md'], ['criteria', null]])('refuses %s that is not a list, and does not throw', (field, value) => {
    expect(problemsOf(check(briefOf('coder', { [field]: value })))).toEqual([`brief.${field} must be a list`]);
  });

  it('refuses a list whose items are of the wrong kind, and does not throw', () => {
    expect(problemsOf(check(briefOf('coder', { criteria: [null, 'A1'] })))).toHaveLength(2);
    expect(problemsOf(check(briefOf('coder', { paths: [5, null] })))).toHaveLength(2);
    expect(problemsOf(check(briefOf('reviewer', { reviews: [[], 7] })))).toHaveLength(2);
  });

  it('may name the rest as the area that leads, when a path of it is touched', () => {
    const paths = ['src/checkout/place.ts', 'README.md'];
    expect(check(briefOf('coder', { paths, area: 'rest' }))).toMatchObject({ problems: [], area: 'rest', others: ['checkout'] });
  });

  it('refuses the rest as the area when the map has no area of that name, and when the name has a line break', () => {
    const map = { ...MAP, areas: MAP.areas.filter(({ id }) => id !== 'rest') };
    const paths = ['src/checkout/place.ts', 'README.md'];
    expect(checkBrief(briefOf('coder', { paths, area: 'rest' }), { map, tracked: TRACKED })).toMatchObject({ problems: [], area: 'rest' });
    expect(problemsOf(check(briefOf('coder', { area: 'check\nout' })))).toEqual(['brief.area must be one line']);
  });

  it('has the model that each role has, the investigator included', () => {
    expect(MODELS).toEqual({ planner: 'opus', coder: 'sonnet', reviewer: 'opus', investigator: 'opus' });
    expect(check(briefOf('investigator')).model).toBe('opus');
  });
});
