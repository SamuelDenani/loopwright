import { describe, it, expect } from 'vitest';
import { OUTCOMES, readAnswer } from '../../loop/lib/outcome.mjs';
import { ROLES } from '../../loop/lib/brief.mjs';

const DONE = { outcome: 'done', evidence: [{ command: 'npm test', showed: '12 passed' }], notChecked: 'The browser.' };
const OF_ROLE = {
  planner: { spec: 'docs/specs/issue-61.md', paths: ['src/checkout/**'] },
  coder: { commits: ['abc1234'] },
  reviewer: { verdict: 'approved', findings: [], criteria: [{ id: 'A1', met: true, ran: 'npm test', showed: '12 passed' }] },
  investigator: { cause: { at: 'src/checkout/place.ts:3', what: 'It rounds twice.' }, reproduced: true, ruledOut: [{ alternative: 'A stale cache', check: 'Cleared it, same result.' }] },
};
const OTHERS = {
  'needs-clarification': { outcome: 'needs-clarification', question: 'Is a gift card a payment or a discount?' },
  'outside-scope': { outcome: 'outside-scope', what: 'The card issuing service.', belongsTo: 'catalog' },
  blocked: { outcome: 'blocked', waitsFor: 'The migration of #60.' },
};
const complete = (outcome, role) => (outcome === 'done' ? { ...DONE, ...OF_ROLE[role] } : OTHERS[outcome]);
const message = (value, around = 'I did it.') => `${around}\n\n\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n\nThat is all.`;
const whatOf = ({ problems }) => problems.map(({ what }) => what);

const cases = OUTCOMES.flatMap((outcome) => ROLES.map((role) => [outcome, role]));
const optional = new Set(['belongsTo']);
const missing = cases.flatMap(([outcome, role]) => Object.keys(complete(outcome, role)).filter((field) => !optional.has(field)).map((field) => [outcome, role, field]));

describe('the four outcomes', () => {
  it.each(cases)('%s from a %s, complete, is accepted as it is', (outcome, role) => {
    expect(readAnswer(message(complete(outcome, role)), role)).toEqual({ problems: [], value: complete(outcome, role) });
  });

  it.each(missing)('%s from a %s without %s is refused, naming it', (outcome, role, field) => {
    const without = Object.fromEntries(Object.entries(complete(outcome, role)).filter(([key]) => key !== field));
    const what = whatOf(readAnswer(message(without), role));
    expect(what).toHaveLength(1);
    expect(what[0]).toContain(field === 'outcome' ? 'outcome must be one of' : `answer.${field}`);
  });

  it('may leave out where outside work belongs, when no area owns it', () => {
    const value = Object.fromEntries(Object.entries(OTHERS['outside-scope']).filter(([key]) => key !== 'belongsTo'));
    expect(readAnswer(message(value), 'coder').problems).toEqual([]);
  });

  it('refuses an outcome that is none of the four, naming them', () => {
    for (const outcome of ['finished', undefined]) {
      expect(whatOf(readAnswer(message({ ...DONE, ...OF_ROLE.coder, outcome }), 'coder'))).toEqual([`outcome must be one of ${OUTCOMES.join(', ')}; the answer is one JSON object that has it`]);
    }
  });

  it('refuses a field that the outcome does not have, and keeps the text trimmed', () => {
    expect(whatOf(readAnswer(message({ ...OTHERS.blocked, waitsfor: 'x' }), 'coder'))).toEqual(['answer: unknown field "waitsfor"']);
    expect(readAnswer(message({ ...OTHERS.blocked, waitsFor: '  the migration  ' }), 'coder').value.waitsFor).toBe('the migration');
  });
});

describe('a done answer', () => {
  const coder = { ...DONE, ...OF_ROLE.coder };
  const refusedFor = (value, role = 'coder') => whatOf(readAnswer(message(value), role));

  it('is refused with no evidence, or with a command or what it showed left empty', () => {
    expect(refusedFor({ ...coder, evidence: [] })).toEqual([expect.stringContaining('answer.evidence needs at least 1')]);
    expect(refusedFor({ ...coder, evidence: [{ command: '', showed: 'ok' }] })).toEqual([expect.stringContaining('evidence[0].command must be text')]);
    expect(refusedFor({ ...coder, evidence: [{ command: 'npm test', showed: ' ' }] })).toEqual([expect.stringContaining('evidence[0].showed must be text')]);
  });

  it('is refused with nothing said of what was not checked', () => {
    for (const notChecked of ['', '  ', [], null]) expect(refusedFor({ ...coder, notChecked })).toEqual([expect.stringContaining('answer.notChecked must be text')]);
  });

  it('is refused with the part of another role, which is a field that it does not have', () => {
    expect(refusedFor({ ...coder, spec: 'x' })).toEqual(['answer: unknown field "spec"']);
    expect(refusedFor({ ...DONE, ...OF_ROLE.planner, paths: ['src/*.ts'] }, 'planner')).toEqual([expect.stringMatching(/answer\.paths\[0\]: src\/\*\.ts/)]);
  });

  it('is refused for an investigator who ruled out nothing, and for a role that is none', () => {
    expect(refusedFor({ ...DONE, ...OF_ROLE.investigator, ruledOut: [] }, 'investigator')).toEqual([expect.stringContaining('ruledOut needs at least 1')]);
    expect(refusedFor(coder, 'tester')).toEqual([`role "tester" is none of ${ROLES.join(', ')}`]);
  });
});

describe('the verdict of a reviewer', () => {
  const review = (extra) => whatOf(readAnswer(message({ ...DONE, ...OF_ROLE.reviewer, ...extra }), 'reviewer'));
  const unmet = { id: 'A2', met: false, ran: 'npm test', showed: 'A2 fails' };
  const met = OF_ROLE.reviewer.criteria;

  it('is refused as approved when a criterion is not met', () => {
    expect(review({ criteria: [...met, unmet] })).toEqual(['answer.verdict is approved, but A2 is not met']);
  });

  it('is refused as changes with no finding and every criterion met, and accepted with a finding or a criterion that is not', () => {
    expect(review({ verdict: 'changes' })).toEqual(['answer.verdict is changes, but there is no finding and every criterion is met']);
    expect(review({ verdict: 'changes', findings: ['Rounds twice.'] })).toEqual([]);
    expect(review({ verdict: 'changes', criteria: [...met, unmet] })).toEqual([]);
  });

  it('is refused for a criterion that did not say what ran or what it showed', () => {
    expect(review({ criteria: [{ id: 'A1', met: true, ran: '', showed: 'x' }] })).toEqual([expect.stringContaining('criteria[0].ran must be text')]);
    expect(review({ criteria: [{ id: 'A1', met: true, ran: 'x' }] })).toEqual(['answer.criteria[0].showed is missing']);
  });
});

describe('the message around the block', () => {
  const block = (value) => `\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;
  const coder = complete('done', 'coder');
  const read = (text) => readAnswer(text, 'coder');

  it('is prose that may come before and after one json block', () => {
    expect(read(message(coder, 'I checked it all.\nSee below.')).value).toEqual(coder);
    expect(read(block(coder)).value).toEqual(coder);
    expect(read(message(coder).replace(/\n/g, '\r\n')).value).toEqual(coder);
  });

  it('is refused with two json blocks, even when they are the same', () => {
    expect(whatOf(read(`${block(coder)}\n\nOr rather:\n\n${block(OTHERS.blocked)}`))).toEqual([expect.stringMatching(/exactly one json block.*has 2/)]);
    expect(read(`${block(coder)}\n${block(coder)}`).problems).toHaveLength(1);
  });

  it('is refused with no json block, or with a block of another language only', () => {
    expect(whatOf(read('All done.'))).toEqual([expect.stringMatching(/exactly one json block.*has none/)]);
    expect(whatOf(read(`\`\`\`bash\n${JSON.stringify(coder)}\n\`\`\``))).toEqual([expect.stringMatching(/has none/)]);
    expect(whatOf(read(`${JSON.stringify(coder)}`))).toEqual([expect.stringMatching(/has none/)]);
  });

  it('does not count a block of another language beside the json block', () => {
    expect(read(`\`\`\`bash\nnpm test\n\`\`\`\n${block(coder)}`).value).toEqual(coder);
  });

  it('is refused with the message of the parser when the block is broken, or is not an object', () => {
    const broken = '{"outcome": "done",}';
    let parser = '';
    try {
      JSON.parse(broken);
    } catch (error) {
      parser = error.message;
    }
    expect(whatOf(read(`\`\`\`json\n${broken}\n\`\`\``))).toEqual([`the json block is not JSON: ${parser}`]);
    expect(whatOf(read('```json\n[1]\n```'))).toEqual([expect.stringContaining('outcome must be one of')]);
  });
});
