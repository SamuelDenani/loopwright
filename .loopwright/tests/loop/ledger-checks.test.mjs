import { describe, it, expect } from 'vitest';
import { checkDispatch } from '../../loop/lib/ledger/check-dispatch.mjs';
import { checkEvent } from '../../loop/lib/ledger/checks.mjs';
import { keyOf, sameWork } from '../../loop/lib/ledger/keys.mjs';
import { stateOf } from '../../loop/lib/ledger/state.mjs';
import { approvals } from './ledger-written.mjs';

const AT = '2026-01-02T03:04:05.000Z';
const A = [{ id: 'A1', action: 'a', effect: 'e', check: 'c' }];
const tasks = { type: 'tasks', at: AT, base: 'main', tasks: [{ id: 1, title: 'T', paths: [], blockedBy: [], criteria: A, labels: [] }] };
const work = (id, extra) => ({ type: 'dispatch', at: AT, id, task: 1, role: 'coder', area: 'a', others: [], criteria: ['A1'], step: { n: 1, of: 3, text: 'x' }, ...extra });
const back = (dispatch, answer) => ({ type: 'return', at: AT, dispatch, answer, head: 'h' });
const done = { outcome: 'done' };
const verdict = (v) => ({ outcome: 'done', verdict: v, findings: [] });
const whys = (events, event) => checkDispatch(stateOf([tasks, ...approvals(tasks), ...events]), event).map(({ what }) => what);
const reviewOf = (id, area, scope, reviews = ['d1']) => work(id, { role: 'reviewer', area, scope, reviews, step: undefined });

describe('what is the same dispatch', () => {
  const open = work('d1');
  const asked = (extra) => whys([open], work('d2', extra));

  it('is the same task, role, area and step, with nothing else the matter', () => {
    expect(asked({})).toEqual(['d1 is the same dispatch and has not come back: if its agent is gone, say so with --reason']);
  });

  it.each([
    ['another task', { task: 2 }],
    ['another role', { role: 'investigator', step: undefined }],
    ['another area', { area: 'b' }],
    ['another step', { step: { n: 2, of: 3, text: 'x' } }],
    ['another fix', { step: undefined, fix: 'The other one.' }],
  ])('is not so for %s', (_, extra) => {
    const second = { ...tasks, tasks: [...tasks.tasks, { ...tasks.tasks[0], id: 2 }] };
    expect(checkDispatch(stateOf([second, ...approvals(second), open]), work('d2', extra)).map(({ what }) => what)).toEqual([]);
  });

  it('compares the text of a fix, and a fix with another text is not it', () => {
    const fix = (id, text) => work(id, { step: undefined, fix: text });
    expect(whys([fix('d1', 'One.')], fix('d2', 'One.'))).toHaveLength(1);
    expect(whys([fix('d1', 'One.')], fix('d2', 'Two.'))).toEqual([]);
  });

  it('tells a reviewer from the coder of the step that it reviews, as they share a key', () => {
    const redone = [work('d1'), back('d1', done), { ...work('d3'), reason: 'Again.' }];
    expect(keyOf(reviewOf('d4', 'a', 'step'), { d1: work('d1') })).toBe('step:1');
    expect(whys(redone, reviewOf('d4', 'a', 'step'))).toEqual([]);
  });

  it('is not so once the first came back', () => {
    expect(whys([open, back('d1', done)], work('d2'))).toEqual([]);
  });
});

describe('the key of a dispatch', () => {
  const byId = { d1: work('d1', { step: { n: 3, of: 4, text: 'x' } }) };
  it('is the step, branch for a review of the branch, fix for a coder with no step, and the role for the rest', () => {
    expect(keyOf(work('d2'), byId)).toBe('step:1');
    expect(keyOf(reviewOf('d2', 'a', 'branch'), byId)).toBe('branch');
    expect(keyOf(reviewOf('d2', 'a', 'step'), byId)).toBe('step:3');
    expect(keyOf(work('d2', { step: undefined, fix: 'x' }), byId)).toBe('fix');
    expect(keyOf(work('d2', { role: 'planner', step: undefined }), byId)).toBe('planner');
    expect(keyOf(work('d2', { role: 'investigator', step: undefined }), byId)).toBe('investigator');
  });

  it('tells a fix from the branch, and one role from another, in sameWork', () => {
    const fix = work('d2', { step: undefined, fix: 'x' });
    expect(sameWork(fix, reviewOf('d3', 'a', 'branch'), byId)).toBe(false);
    expect(sameWork(fix, work('d3', { step: undefined, fix: 'x' }), byId)).toBe(true);
  });
});

describe('when a dispatch needs a reason because the work is finished', () => {
  const approvedBranch = (areaOthers) => [work('d1', { others: areaOthers }), back('d1', done), reviewOf('d2', 'a', 'branch'), back('d2', verdict('approved'))];
  const later = (id, extra) => work(id, extra);

  it('is for a coder on an approved step, and not for another step', () => {
    const step = [work('d1', { step: { n: 2, of: 3, text: 'x' } }), back('d1', done), reviewOf('d2', 'a', 'step'), back('d2', verdict('approved'))];
    expect(whys(step, later('d3', { step: { n: 2, of: 3, text: 'x' } }))).toEqual(['step 2 of task #1 is approved: say why it is done again with --reason']);
    expect(whys(step, later('d3'))).toEqual([]);
  });

  it('is for a reviewer of a step that is approved, and not for a reviewer of the branch', () => {
    const step = [work('d1'), back('d1', done), reviewOf('d2', 'a', 'step'), back('d2', verdict('approved'))];
    expect(whys(step, reviewOf('d3', 'a', 'step'))).toHaveLength(1);
    expect(whys(step, reviewOf('d3', 'a', 'branch'))).toEqual([]);
  });

  it('is for a reviewer of an area whose last review is approved with no code since, and not for a reviewer of another area', () => {
    const events = approvedBranch(['b']);
    expect(whys(events, reviewOf('d3', 'a', 'branch'))).toEqual(['the review of a for task #1 is approved and no code came since: say why it is reviewed again with --reason']);
    expect(whys(events, reviewOf('d3', 'b', 'branch'))).toEqual([]);
  });

  it('is not for a reviewer once code came since', () => {
    expect(whys([...approvedBranch([]), work('d3', { step: undefined, fix: 'x' }), back('d3', done)], reviewOf('d4', 'a', 'branch'))).toEqual([]);
  });

  it('is for a planner on an approved task, and not for a fix or an investigator', () => {
    const events = approvedBranch([]);
    expect(whys(events, work('d3', { role: 'planner', step: undefined }))).toEqual(['task #1 is approved: say why it is done again with --reason']);
    expect(whys(events, work('d3', { step: undefined, fix: 'x' }))).toEqual([]);
    expect(whys(events, work('d3', { role: 'investigator', step: undefined }))).toEqual([]);
  });

  it('is given by a reason', () => {
    expect(whys(approvedBranch([]), { ...work('d3', { role: 'planner', step: undefined }), reason: 'Again.' })).toEqual([]);
  });
});

describe('what a set of tasks may not hold', () => {
  it('is a criterion id used twice in one task', () => {
    const twice = { ...tasks, tasks: [{ ...tasks.tasks[0], criteria: [...A, ...A] }] };
    expect(checkEvent(stateOf([]), twice).map(({ what }) => what)).toEqual(['#1 has the criterion A1 twice']);
  });
});
