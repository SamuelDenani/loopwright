/** Behaviour that was only held by the code that has it: each test fails when its line is taken out. */
import { describe, it, expect } from 'vitest';
import { checkBrief } from '../../loop/lib/brief.mjs';
import { lineOrLines } from '../../loop/lib/fields.mjs';
import { checkDispatch } from '../../loop/lib/ledger/check-dispatch.mjs';
import { render, viewOf } from '../../loop/lib/ledger/status.mjs';
import { stateOf } from '../../loop/lib/ledger/state.mjs';
import { MAP, TRACKED, briefOf, promptFor, without } from './brief-support.mjs';
import { approvals } from './ledger-written.mjs';
import { force, nextJson, out, shop, taskOf, tasksEvent } from './next-support.mjs';

const AT = '2026-01-02T03:04:05.000Z';
const A = [{ id: 'A1', action: 'a', effect: 'e', check: 'c' }];
const tasks = { type: 'tasks', at: AT, base: 'main', tasks: [{ id: 1, title: 'T', paths: [], blockedBy: [], criteria: A, labels: [] }] };
const FINDING = 'TestTotal fails with a gift card';
const LONG = { at: 'src/totals.ts:12', what: 'The card\nis taken\r\noff twice.' };
const fixOf = (id, extra) => ({ type: 'dispatch', at: AT, id, task: 1, role: 'coder', area: 'a', others: [], criteria: ['A1'], fix: `Fix ${id}.`, finding: FINDING, ...extra });
const back = (dispatch) => ({ type: 'return', at: AT, dispatch, answer: { outcome: 'done', evidence: [{ command: 'c', showed: 's' }], notChecked: 'x', commits: ['abc'] }, head: 'h' });

describe('a cause of several lines', () => {
  it('is on one line in the refusal of a second fix', () => {
    const state = stateOf([tasks, ...approvals(tasks), fixOf('d1', { cause: LONG }), back('d1')]);
    const [what, ...more] = checkDispatch(state, fixOf('d2', { cause: { at: LONG.at, what: 'Else.' } })).map((one) => one.what);
    expect(more).toEqual([]);
    expect(what).toContain('under the cause "src/totals.ts:12: The card is taken off twice."');
  });

  it('is on one line in the finding of loop status', () => {
    const state = stateOf([tasks, ...approvals(tasks), fixOf('d1', { cause: LONG }), back('d1')]);
    const text = render(viewOf({ state, torn: [] }, { rfc: 12, file: '/f' }), new Date(AT));
    expect(text.split('\n')).toContain(`  finding "${FINDING}": d1 done, cause "src/totals.ts:12: The card is taken off twice."`);
  });
});

describe('a finding of more than three lines', () => {
  const FOUR = ['src/a.go: breaks', 'src/b.go: breaks', 'TestC fails', 'gate: complexity of d.go'];

  it('is kept whole, in order, by the field and by the brief, and each line is in the prompt', () => {
    expect(lineOrLines(FOUR, 'finding')).toEqual({ errors: [], value: FOUR });
    const brief = { ...without(briefOf('coder'), 'step'), fix: 'Fix it.', finding: FOUR };
    expect(checkBrief(brief, { map: MAP, tracked: TRACKED })).toMatchObject({ problems: [], brief: { finding: FOUR } });
    expect(promptFor('coder', { step: undefined, fix: 'Fix it.', finding: FOUR })).toContain(`Findings:\n${FOUR.map((one) => `- ${one}`).join('\n')}`);
  });
});

describe('a force of another RFC', () => {
  it('does not count for loop next, which reads the forces of its own ledger only', async () => {
    const mine = [tasksEvent([taskOf(62, { paths: ['src/a/**'] })])];
    const theirs = [tasksEvent([taskOf(40, { paths: ['src/a/**'] })]), out(40, 'd1'), force(62, 40, 'Go on.', 5)];
    const json = await nextJson(shop({ 12: mine, 7: theirs }));
    expect(json.start).toEqual([]);
    expect(json.wait[0]).toMatchObject({ id: 62, reasons: [{ kind: 'overlap', with: { rfc: 7, id: 40 } }] });
  });
});
