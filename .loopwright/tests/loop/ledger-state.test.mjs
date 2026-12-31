import { describe, it, expect } from 'vitest';
import { stateOf } from '../../loop/lib/ledger/state.mjs';

const AT = '2026-01-02T03:04:05.000Z';
const START = { type: 'tasks', at: AT, base: 'main', tasks: [1, 2].map((id) => ({ id, title: `T${id}`, paths: [], blockedBy: id > 1 ? [id - 1] : [], criteria: [], labels: [] })) };
const coder = (id, n = 1) => ({ type: 'dispatch', at: AT, id, task: 1, role: 'coder', area: 'a', step: { n, of: 2, text: 'x' } });
const review = (id, area, reviews, scope = 'branch') => ({ type: 'dispatch', at: AT, id, task: 1, role: 'reviewer', area, scope, reviews });
const back = (dispatch, answer) => ({ type: 'return', at: AT, dispatch, answer, head: 'h' });
const done = { outcome: 'done' };
const verdict = (v) => ({ outcome: 'done', verdict: v, findings: v === 'changes' ? ['f'] : [] });
const blocked = { outcome: 'blocked', waitsFor: 'w' };
const statusOf = (...events) => stateOf([START, ...events]).tasks[1].status;
const RULING = { type: 'ruling', at: AT, dispatch: 'd1', question: 'q', decision: 'd', by: 'author', costIfWrong: 'c' };

describe('the status of a task', () => {
  it('is waiting until something is dispatched, running while it is open, and working when nothing is open and it is not finished', () => {
    expect(statusOf()).toBe('waiting');
    expect(statusOf(coder('d1'))).toBe('running');
    expect(statusOf(coder('d1'), back('d1', done))).toBe('working');
  });

  it('is needs-answer for a question and blocked for a block', () => {
    expect(statusOf(coder('d1'), back('d1', { outcome: 'needs-clarification', question: 'q' }))).toBe('needs-answer');
    expect(statusOf(coder('d1'), back('d1', { outcome: 'outside-scope', what: 'w' }))).toBe('needs-answer');
    expect(statusOf(coder('d1'), back('d1', blocked))).toBe('blocked');
  });

  it('is over for a question with a ruling that names its dispatch', () => {
    expect(statusOf(coder('d1'), back('d1', blocked), RULING)).toBe('working');
    expect(statusOf(coder('d1'), back('d1', blocked), { ...RULING, dispatch: 'd2' })).toBe('blocked');
  });

  it('is over for a block with a later dispatch for the same step, and not with one for another step', () => {
    expect(statusOf(coder('d1'), back('d1', blocked), coder('d2', 2), back('d2', done))).toBe('blocked');
    expect(statusOf(coder('d1'), back('d1', blocked), coder('d2', 1), back('d2', done))).toBe('working');
  });

  it('is approved when the last review of each area of the branch is', () => {
    const base = [coder('d1'), back('d1', done)];
    expect(statusOf(...base, review('d2', 'a', ['d1']), back('d2', verdict('approved')))).toBe('approved');
    expect(statusOf(...base, review('d2', 'a', ['d1']), back('d2', verdict('approved')), review('d3', 'b', ['d1']), back('d3', verdict('changes')))).toBe('working');
    expect(statusOf(...base, review('d2', 'a', ['d1']), back('d2', verdict('changes')), review('d3', 'a', ['d1']), back('d3', verdict('approved')))).toBe('approved');
  });

  it('falls back to working when a coder finishes after the review', () => {
    expect(statusOf(coder('d1'), back('d1', done), review('d2', 'a', ['d1']), back('d2', verdict('approved')), coder('d3'), back('d3', done))).toBe('working');
  });

  it('is merged or closed, and that is the end', () => {
    expect(statusOf(coder('d1'), { type: 'merged', at: AT, task: 1, pr: 5, commit: 'abc1234' })).toBe('merged');
    expect(statusOf({ type: 'closed', at: AT, task: 1, why: 'w' })).toBe('closed');
  });
});

describe('the state', () => {
  it('knows what each task waits on: the blockers that are neither merged nor closed', () => {
    expect(stateOf([START]).tasks[2].waitsOn).toEqual([1]);
    expect(stateOf([START, { type: 'merged', at: AT, task: 1, pr: 5, commit: 'abc1234' }]).tasks[2].waitsOn).toEqual([]);
  });

  it('knows the base, and whether a task has started', () => {
    expect(stateOf([START]).base).toBe('main');
    expect(stateOf([START]).started).toBe(false);
    expect(stateOf([START, coder('d1')]).started).toBe(true);
  });

  it('numbers the next dispatch after the highest one it has, so that a line that was lost does not give an id twice', () => {
    expect(stateOf([START, coder('d1'), coder('d3')]).next).toBe('d4');
    expect(stateOf([]).next).toBe('d1');
  });

  it('keeps every round, in the order of the dispatches', () => {
    const state = stateOf([START, coder('d1'), back('d1', done), review('d2', 'a', ['d1'])]);
    expect(state.tasks[1].rounds.map(({ dispatch, outcome }) => [dispatch, outcome])).toEqual([['d1', 'done'], ['d2', null]]);
  });

  it('survives a task line that was lost: the task shows, and is not registered', () => {
    expect(stateOf([coder('d1')]).tasks[1]).toMatchObject({ registered: false, status: 'running' });
  });
});
