import { describe, it, expect } from 'vitest';
import { prBody } from '../../loop/lib/ledger/pr-body.mjs';
import { stateOf } from '../../loop/lib/ledger/state.mjs';
import { DONE, T, back, coder, reviewer } from './ledger-written.mjs';
import { A1, A2, taskOf } from './ledger-support.mjs';

const START = '<!-- loop pr-body -->';
const END = '<!-- /loop pr-body -->';
const MET = (id, extra = {}) => ({ id, met: true, ran: 'npm test', showed: 'ok', ...extra });
const RULING = { type: 'ruling', at: T(6), task: 61, question: 'Q?', decision: 'D.', by: 'author', costIfWrong: 'C.' };

/** The body of task 61, whose one review answered A1 and A2 with `answers`, and who said `notChecked`. */
function bodyOf({ answers = [MET('A1'), MET('A2')], notChecked = 'n', task = taskOf(61), rulings = [], home } = {}) {
  const events = [
    { type: 'tasks', at: T(1), base: 'main', tasks: [task] },
    coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'], notChecked }),
    reviewer('d2', 4, ['d1']), back('d2', 5, { ...DONE, verdict: 'approved', findings: [], criteria: answers, notChecked: 'r' }),
    ...rulings,
  ];
  const state = stateOf(events);
  return prBody(state, state.tasks[61], { home });
}
const sawIn = (out) => out.split('\n').find((line) => line.startsWith('| **A1')).split(' | ')[2];

describe('the home folder, written as ~', () => {
  it('is left out when it is only /, which would take every path for a path of the home', () => {
    expect(sawIn(bodyOf({ answers: [MET('A1', { showed: 'read /usr/bin/test' }), MET('A2')], home: '/' }))).toBe('read /usr/bin/test');
  });

  it('is found when it is given with a slash at its end', () => {
    expect(sawIn(bodyOf({ answers: [MET('A1', { showed: 'read /h/ome/x' }), MET('A2')], home: '/h/ome/' }))).toBe('read ~/x');
  });
});

describe('a cell, cut and flattened', () => {
  it('is cut by characters, and not inside a character that takes two code units', () => {
    const cut = sawIn(bodyOf({ answers: [MET('A1', { showed: '😀'.repeat(600) }), MET('A2')] }));
    expect(cut).toBe(`${'😀'.repeat(499)}…`);
    expect(sawIn(bodyOf({ answers: [MET('A1', { showed: '😀'.repeat(500) }), MET('A2')] }))).toBe('😀'.repeat(500));
  });

  it('is cut once its lines are one, so that a long break does not use up its room', () => {
    expect(sawIn(bodyOf({ answers: [MET('A1', { showed: `q${'\n'.repeat(520)}tail` }), MET('A2')] }))).toBe('q tail');
  });
});

describe('text from an agent that carries a marker of the body, or any comment', () => {
  const HOSTILE = `a ${START} b ${END} c <!-- x --> d <!---->`;

  it('is broken up, so that each marker is there once, first and last, and a comment does not vanish when it is shown', () => {
    const task = taskOf(61, { criteria: [{ ...A1, action: HOSTILE }, A2] });
    const rulings = [{ ...RULING, question: HOSTILE, decision: HOSTILE, costIfWrong: HOSTILE }];
    const out = bodyOf({ task, rulings, notChecked: HOSTILE, answers: [MET('A1', { ran: HOSTILE, showed: HOSTILE }), MET('A2')] });
    const lines = out.split('\n');
    expect([lines[0], lines.at(-1)]).toEqual([START, END]);
    expect(out.split(START)).toHaveLength(2);
    expect(out.split(END)).toHaveLength(2);
    expect(out.match(/<!--/g)).toHaveLength(2);
    expect(out.match(/-->/g)).toHaveLength(2);
    expect(out).toContain('<!\u200b-- x --\u200b>');
  });
});
