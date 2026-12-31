import { describe, it, expect } from 'vitest';
import { checkOutcome, readAnswer } from '../../loop/lib/outcome.mjs';

const DONE = { outcome: 'done', evidence: [{ command: 'npm test', showed: '12 passed' }], notChecked: 'The browser.' };
const REVIEW = { ...DONE, verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: 'npm test', showed: 'ok' }] };
const PLAN = { ...DONE, spec: 'docs/spec.md', paths: ['src/checkout/**'] };
const CODER = { ...DONE, commits: ['abc1234'] };
const INVESTIGATION = { ...DONE, cause: { at: 'a.ts:1', what: 'It rounds.' }, reproduced: true, ruledOut: [{ alternative: 'Cache', check: 'Cleared it.' }] };
const whatOf = ({ problems }) => problems.map(({ what }) => what);

describe('the values of a done answer', () => {
  it.each([
    ['planner', { ...PLAN, paths: [] }, 'answer.paths needs at least 1'],
    ['coder', { ...CODER, commits: [] }, 'answer.commits needs at least 1'],
    ['reviewer', { ...REVIEW, criteria: [] }, 'answer.criteria needs at least 1'],
    ['investigator', { ...INVESTIGATION, ruledOut: [] }, 'answer.ruledOut needs at least 1'],
    ['coder', { ...CODER, evidence: [] }, 'answer.evidence needs at least 1'],
  ])('needs at least one: a %s with %s', (role, value, what) => {
    expect(whatOf(checkOutcome(value, role))).toEqual([what]);
  });

  it.each(['approve', 'APPROVED', '', true, null])('has no verdict %j: it is approved or changes', (verdict) => {
    expect(whatOf(checkOutcome({ ...REVIEW, verdict }, 'reviewer'))).toEqual(['answer.verdict must be approved or changes']);
  });

  it.each(['false', 'true', 0, 1, null])('has no met %j, which is not true or false, and "false" does not approve', (met) => {
    const criteria = [{ id: 'A1', met, ran: 'x', showed: 'y' }];
    expect(whatOf(checkOutcome({ ...REVIEW, criteria }, 'reviewer'))).toEqual(['answer.criteria[0].met must be true or false']);
  });

  it.each(['yes', 1, null])('has no reproduced %j: it is true or false', (reproduced) => {
    expect(whatOf(checkOutcome({ ...INVESTIGATION, reproduced }, 'investigator'))).toEqual(['answer.reproduced must be true or false']);
  });

  it.each([['evidence', CODER, 'coder'], ['commits', CODER, 'coder'], ['findings', REVIEW, 'reviewer'], ['cause', INVESTIGATION, 'investigator']])('refuses %s of the wrong kind, and does not throw', (field, value, role) => {
    for (const wrong of ['text', 7, null, {}]) {
      const { problems } = checkOutcome({ ...value, [field]: wrong }, role);
      expect(problems.length, `${field} ${JSON.stringify(wrong)}`).toBeGreaterThan(0);
    }
  });
});

describe('what is not an answer', () => {
  it.each([[[1]], [null], ['done'], [7], [{}]])('is refused as %j, which is not an object with an outcome', (value) => {
    expect(whatOf(checkOutcome(value, 'coder'))).toEqual([expect.stringContaining('outcome must be one of')]);
  });

  it('is refused for JSON that is null or a list, when it is the block of a message', () => {
    expect(readAnswer('```json\nnull\n```', 'coder').problems).toHaveLength(1);
    expect(readAnswer('```json\n[]\n```', 'coder').problems).toHaveLength(1);
  });

  it('is refused for a role that is none, whatever else is in it', () => {
    expect(whatOf(checkOutcome(CODER, 'tester'))).toEqual(['role "tester" is none of planner, coder, reviewer, investigator']);
    expect(whatOf(checkOutcome(CODER, undefined))).toHaveLength(1);
  });
});
