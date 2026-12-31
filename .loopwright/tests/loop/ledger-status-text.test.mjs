import { describe, it, expect } from 'vitest';
import { DONE, LEDGER, T, back, coder, fresh, reviewer, written } from './ledger-written.mjs';
import { taskOf } from './ledger-support.mjs';

/** Task 61 was reviewed and asked for changes, 62 lost its agent and went out again, 63 asked a question of two lines. */
const TALE = [
  { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61), taskOf(62, { paths: ['src/catalog/**'] }), taskOf(63, { paths: ['src/x/**'] })] },
  coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }),
  reviewer('d2', 4, ['d1']), back('d2', 5, { ...DONE, verdict: 'changes', findings: ['Total can go negative.\nAlso on a zero cart.'], criteria: [] }),
  { ...coder('d3', 2, 1), task: 62 }, { ...coder('d4', 6, 1), task: 62, replaces: 'd3' },
  { ...coder('d5', 2, 1), task: 63 },
  { type: 'return', at: T(3), dispatch: 'd5', answer: { outcome: 'needs-clarification', question: 'Is a negative price a refund?\nOr an error?' }, head: 'abc' },
  { type: 'ruling', at: T(9), task: 61, question: 'Cents or euros?', decision: 'Cents.\nNo rounding.', by: 'author', costIfWrong: 'A migration.' },
];

describe('loop status for a person who lost the session', () => {
  it('tells a review that asked for changes, a dispatch that was replaced, and a question, each inside its item', () => {
    expect(fresh(written(TALE)).out.split('\n')).toEqual([
      'RFC 12 · 3 tasks · base main',
      '#61 Task 61: working',
      '  waits for an approval: none is recorded',
      '  stopped after d2 reviewer, branch review: done, verdict changes',
      '  changes asked by d2 (branch review of checkout):',
      '    - Total can go negative.',
      '      Also on a zero cart.',
      '  2 dispatches, 0 fix rounds',
      '#62 Task 62: running',
      '  waits for an approval: none is recorded',
      `  d4 coder Vera · checkout: step 1 of 3, sonnet, since ${T(6)} (21 h ago)`,
      '    prompt: /p/d4.md',
      '  d3 was replaced by d4',
      '  2 dispatches, 0 fix rounds',
      '#63 Task 63: needs-answer',
      '  waits for an approval: none is recorded',
      '  1 dispatch, 0 fix rounds',
      '',
      'Waits on the person:',
      '  #63 d5 needs-clarification: Is a negative price a refund?',
      '    Or an error?',
      '',
      'Rulings:',
      '  #61 Cents or euros? Cents.',
      '    No rounding. (author; if wrong: A migration.)',
    ]);
  });

  it('says in --json which is approved and which is still to review, and what changes were asked', () => {
    const [first] = JSON.parse(fresh(written(TALE), '--json').out).tasks;
    expect(first.review).toEqual({ approved: [], toReview: [], changes: [{ dispatch: 'd2', of: 'branch review of checkout', findings: ['Total can go negative.\nAlso on a zero cart.'] }] });
  });

  it('keeps blocked out of what waits on the person, and in the task', () => {
    const events = [...LEDGER.slice(0, 2), back('d1', 3, { outcome: 'blocked', waitsFor: 'The API schema.' })];
    const json = JSON.parse(fresh(written(events), '--json').out);
    expect(json.waitingOnPerson).toEqual([]);
    expect(json.tasks[0].asks).toEqual([{ dispatch: 'd1', outcome: 'blocked', text: 'The API schema.' }]);
    expect(fresh(written(events)).out).toContain('  d1 is blocked, it waits for: The API schema.');
  });

});

describe('loop status, for what is approved', () => {
  it('tells which areas are approved and which are still to review, each on a line of its own', () => {
    const two = (id) => ({ ...coder(id, 2, 1), others: ['catalog'] });
    const events = [LEDGER[0], two('d1'), back('d1', 3, { ...DONE, commits: ['abc'] }), reviewer('d2', 4, ['d1']), back('d2', 5, { ...DONE, verdict: 'approved', findings: [], criteria: [] })];
    const text = fresh(written(events)).out.split('\n');
    expect(text).toContain('  approved: checkout');
    expect(text).toContain('  still to review: catalog');
  });
});

describe('loop status, for how long ago',  () => {
  it('says how long ago in minutes, hours and days, and never a time that is yet to come', () => {
    const ago = (at) => JSON.parse(fresh(written([{ type: 'tasks', at, base: 'main', tasks: [taskOf(61)] }, { ...coder('d1', 1, 1), at }]), '--json').out);
    const line = (at) => fresh(written([{ type: 'tasks', at, base: 'main', tasks: [taskOf(61)] }, { ...coder('d1', 1, 1), at }])).out.split('\n')[3];
    expect(ago('2026-01-02T03:00:00.000Z').tasks[0].open).toHaveLength(1);
    expect(line('2026-01-02T03:00:00.000Z')).toContain('(4 min ago)');
    expect(line('2026-01-02T03:04:05.000Z')).toContain('(under a minute ago)');
    expect(line('2026-01-02T09:00:00.000Z')).toContain('(under a minute ago)');
    expect(line('2025-12-30T03:04:05.000Z')).toContain('(3 d ago)');
  });
});

