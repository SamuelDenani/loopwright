import { describe, it, expect } from 'vitest';
import { checkDispatch } from '../../loop/lib/ledger/check-dispatch.mjs';
import { stateOf } from '../../loop/lib/ledger/state.mjs';
import { approvals } from './ledger-written.mjs';

const AT = '2026-01-02T03:04:05.000Z';
const A = [{ id: 'A1', action: 'a', effect: 'e', check: 'c' }];
const tasks = { type: 'tasks', at: AT, base: 'main', tasks: [1, 2].map((id) => ({ id, title: 'T', paths: [], blockedBy: [], criteria: A, labels: [] })) };
const FINDING = 'TestTotal fails with a gift card';
const CAUSE = { at: 'src/totals.ts:12', what: 'The card is taken off twice.' };
const fixOf = (id, extra) => ({ type: 'dispatch', at: AT, id, task: 1, role: 'coder', area: 'a', others: [], criteria: ['A1'], fix: `Fix ${id}.`, finding: FINDING, ...extra });
const looked = (id, extra) => ({ type: 'dispatch', at: AT, id, task: 1, role: 'investigator', area: 'a', others: [], criteria: ['A1'], ...extra });
const back = (dispatch, answer) => ({ type: 'return', at: AT, dispatch, answer, head: 'h' });
const found = (cause = CAUSE) => ({ outcome: 'done', evidence: [{ command: 'go test', showed: 'FAIL' }], notChecked: 'x', cause, reproduced: true, ruledOut: [{ alternative: 'Cache', check: 'Cleared' }] });
const whys = (events, event) => checkDispatch(stateOf([tasks, ...approvals(tasks), ...events]), event).map(({ what }) => what);
const fixed = (id = 'd1', cause = CAUSE, extra = {}) => [fixOf(id, { cause, ...extra }), back(id, { outcome: 'done' })];

describe('the first fix of a finding', () => {
  it.each([['no cause', {}], ['a cause', { cause: CAUSE }]])('may go with %s', (_, extra) => {
    expect(whys([], fixOf('d1', extra))).toEqual([]);
  });

  it('may go while nothing else is known of the finding, even one that another task fixed', () => {
    expect(whys(fixed('d1', CAUSE, { task: 2 }), fixOf('d2'))).toEqual([]);
  });
});

describe('a second fix of the same finding', () => {
  it('is refused with no cause, and the line names the earlier fix, says that it had none, and says to investigate again', () => {
    expect(whys(fixed('d1', null), fixOf('d2'))).toEqual([expect.stringMatching(/finding "TestTotal fails with a gift card".*d1 fixed it.*no cause.*needs a cause that no earlier fix had.*investigate again/s)]);
  });

  it('is refused with the cause of the first, by the same place, and the line names d1 and that cause', () => {
    const [what, ...more] = whys(fixed(), fixOf('d2', { cause: { at: CAUSE.at, what: 'Something else.' } }));
    expect(more).toEqual([]);
    expect(what).toMatch(/d1 fixed it under the cause "src\/totals\.ts:12: The card is taken off twice\."\. This fix has the same cause.*investigate again/s);
  });

  it.each([
    ['the same words in another case and spacing', { at: 'src/other.ts:3', what: 'the CARD is   taken off twice.' }],
    ['the same place in another case and spacing', { at: 'SRC/totals.ts:12 ', what: 'Another thing.' }],
  ])('is refused with %s', (_, cause) => {
    expect(whys(fixed(), fixOf('d2', { cause }))).toEqual([expect.stringContaining('d1 fixed it under the cause')]);
  });

  it('is accepted with a cause that is different in place and in words', () => {
    expect(whys(fixed(), fixOf('d2', { cause: { at: 'src/fees.ts:7', what: 'The fee is added to the total.' } }))).toEqual([]);
  });

  it('is refused with a reason too: --reason does not get past it', () => {
    expect(whys(fixed(), fixOf('d2', { reason: 'Because I say so.' }))).toEqual([expect.stringContaining('investigate again')]);
  });

  it('is the same finding without regard to case and spacing, and a step round counts as a fix', () => {
    const step = { fix: undefined, step: { n: 1, of: 3, text: 'x' } };
    expect(whys(fixed('d1', CAUSE, step), fixOf('d2', { finding: '  testtotal FAILS with   a gift card', cause: CAUSE }))).toEqual([expect.stringContaining('d1 fixed it')]);
  });

  it('is judged against every earlier fix: the cause of the second may not come back at the third', () => {
    const second = { at: 'src/fees.ts:7', what: 'The fee is added to the total.' };
    const events = [...fixed(), ...fixed('d2', second)];
    expect(whys(events, fixOf('d3', { cause: CAUSE }))).toEqual([expect.stringContaining('d1 fixed it under the cause')]);
    expect(whys(events, fixOf('d3', { cause: second }))).toEqual([expect.stringContaining('d2 fixed it under the cause "src/fees.ts:7')]);
  });
});

describe('what is not an earlier fix', () => {
  it.each([
    ['another finding', fixed('d1', CAUSE, { finding: 'Another test fails' })],
    ['a fix of another task', fixed('d1', CAUSE, { task: 2 })],
    ['a fix that came back blocked', [fixOf('d1', { cause: CAUSE }), back('d1', { outcome: 'blocked', waitsFor: 'x' })]],
    ['a fix that came back with a question', [fixOf('d1', { cause: CAUSE }), back('d1', { outcome: 'needs-clarification', question: 'x' })]],
    ['a fix that was replaced', [fixOf('d1', { cause: CAUSE }), fixOf('d2', { cause: { at: 'x.ts:1', what: 'Another.' }, replaces: 'd1' })]],
    ['a coder with no finding', fixed('d1', CAUSE, { finding: undefined, step: { n: 1, of: 3, text: 'x' }, fix: undefined })],
  ])('%s', (_, events) => {
    expect(whys(events, fixOf('d3', { cause: CAUSE, finding: events[0].finding === undefined ? undefined : FINDING }))).toEqual([]);
  });

  it('is not the fix that this very dispatch replaces, and is one that is still open and is not replaced', () => {
    const same = { fix: 'Fix it.', cause: CAUSE };
    expect(whys([fixOf('d1', same)], fixOf('d2', { ...same, reason: 'The agent is gone.' }))).toEqual([]);
    expect(whys([fixOf('d1', same)], fixOf('d2', { cause: CAUSE }))).toEqual([expect.stringContaining('d1 is fixing it under the cause')]);
  });
});

describe('the investigation that a fix names', () => {
  const ASKED = (id = 'd1') => fixOf('d9', { fix: undefined, step: { n: 1, of: 3, text: 'x' }, investigation: id });

  it('is a dispatch of the same task, an investigator, that came back done', () => {
    expect(whys([looked('d1'), back('d1', found())], ASKED())).toEqual([]);
  });

  it.each([
    ['one that is not there', [], 'and there is no such dispatch'],
    ['one of another task', [looked('d1', { task: 2 }), back('d1', found())], 'is a dispatch of task #2'],
    ['a coder', [fixOf('d1'), back('d1', { outcome: 'done' })], 'd1 is a coder, not an investigator'],
    ['one still open', [looked('d1')], 'it is still open'],
    ['one that came back blocked', [looked('d1'), back('d1', { outcome: 'blocked', waitsFor: 'The log.' })], 'it came back blocked'],
    ['one that was replaced', [looked('d1'), looked('d2', { replaces: 'd1' })], 'it was replaced by d2'],
  ])('is refused for %s, and with a reason too', (_, events, what) => {
    for (const reason of [undefined, 'Because.']) expect(whys(events, { ...ASKED(), reason })).toEqual([expect.stringContaining(what)]);
  });

  it('gives the cause that counts, so that the same one is not fixed twice', () => {
    const events = [looked('d1'), back('d1', found()), ...fixed('d2', null, { investigation: 'd1' }), looked('d3'), back('d3', found())];
    expect(whys(events, { ...ASKED('d3'), finding: FINDING })).toEqual([expect.stringContaining('d2 fixed it under the cause "src/totals.ts:12')]);
  });
});
