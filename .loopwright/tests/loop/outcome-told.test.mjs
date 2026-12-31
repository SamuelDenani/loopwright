import { describe, it, expect } from 'vitest';
import { ROLES } from '../../loop/lib/brief.mjs';
import { OUTCOMES, answerShape, checkOutcome } from '../../loop/lib/outcome.mjs';

const TOLD = 'The person said the cache may stay for now.';
const BASE = { evidence: [{ command: 'npm test', showed: 'ok' }], notChecked: 'Nothing else.' };
const DONE = {
  planner: { spec: 'spec.md', paths: ['dir/**'] },
  coder: { commits: ['abc123'] },
  reviewer: { verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: 'npm test', showed: 'ok' }] },
  investigator: { cause: { at: 'a.mjs:1', what: 'The loop never ends.' }, reproduced: true, ruledOut: [{ alternative: 'The disk', check: 'df' }] },
};
const OTHERS = {
  'needs-clarification': { question: 'Which cache?' },
  'outside-scope': { what: 'The cache.' },
  blocked: { waitsFor: 'The migration.' },
};
const answerOf = (role, outcome) => (outcome === 'done' ? { outcome, ...BASE, ...DONE[role] } : { outcome, ...OTHERS[outcome] });

describe('what a person told the worker', () => {
  const cases = ROLES.flatMap((role) => OUTCOMES.map((outcome) => [role, outcome]));

  it.each(cases)('is kept in the answer of a %s that is %s, and is optional', (role, outcome) => {
    const answer = answerOf(role, outcome);
    expect(checkOutcome(answer, role).problems).toEqual([]);
    const told = checkOutcome({ ...answer, toldByPerson: `  ${TOLD} ` }, role);
    expect(told.problems).toEqual([]);
    expect(told.value.toldByPerson).toBe(TOLD);
  });

  it('is refused when it says nothing', () => {
    const { problems } = checkOutcome({ ...answerOf('coder', 'done'), toldByPerson: ' ' }, 'coder');
    expect(problems.map(({ what }) => what)).toEqual([expect.stringMatching(/toldByPerson must be text/)]);
  });

  it.each(ROLES)('is not in the shape that is printed to a %s', (role) => {
    expect(answerShape(role)).not.toContain('toldByPerson');
  });
});
