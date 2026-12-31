import { describe, it, expect } from 'vitest';
import { stateOf } from '../../loop/lib/ledger/state.mjs';

const AT = '2026-01-02T03:04:05.000Z';
const START = { type: 'tasks', at: AT, base: 'main', tasks: [1, 2].map((id) => ({ id, title: `T${id}`, paths: [], blockedBy: id > 1 ? [id - 1] : [], criteria: [], labels: [] })) };
const coder = (id, n = 1, others = []) => ({ type: 'dispatch', at: AT, id, task: 1, role: 'coder', area: 'a', others, step: { n, of: 2, text: 'x' } });
const review = (id, area, reviews, scope = 'branch') => ({ type: 'dispatch', at: AT, id, task: 1, role: 'reviewer', area, others: [], scope, reviews });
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

});

describe('a branch review that asked for changes', () => {
  it('is not read as approved, in the status or in the lists of the review', () => {
    const events = [coder('d1'), back('d1', done), review('d2', 'a', ['d1']), back('d2', verdict('changes'))];
    const task = stateOf([START, ...events]).tasks[1];
    expect([task.status, task.review.approved, task.review.changes.map(({ dispatch }) => dispatch)]).toEqual(['working', [], ['d2']]);
    expect(task.branch.a.verdict).toBe('changes');
  });
});

describe('the status of a task, once it is reviewed', () => {
  it('is approved when every area that the coders touched has a last review, and all of them are approved', () => {
    const base = [coder('d1', 1, ['b']), back('d1', done)];
    const one = [review('d2', 'a', ['d1']), back('d2', verdict('approved'))];
    expect(statusOf(...base, ...one)).toBe('working');
    expect(statusOf(...base, ...one, review('d3', 'b', ['d1']), back('d3', verdict('approved')))).toBe('approved');
    expect(statusOf(...base, ...one, review('d3', 'b', ['d1']), back('d3', verdict('changes')))).toBe('working');
  });

  it('reads one verdict for each area: the last one', () => {
    const base = [coder('d1'), back('d1', done)];
    expect(statusOf(...base, review('d2', 'a', ['d1']), back('d2', verdict('changes')), review('d3', 'a', ['d1']), back('d3', verdict('approved')))).toBe('approved');
    expect(statusOf(...base, review('d2', 'a', ['d1']), back('d2', verdict('approved')), review('d3', 'a', ['d1']), back('d3', verdict('changes')))).toBe('working');
  });

  it('does not count the review of an area that nobody touched, and is not approved before there is code', () => {
    expect(statusOf(coder('d1'), back('d1', done), review('d2', 'z', ['d1']), back('d2', verdict('approved')))).toBe('working');
    expect(statusOf(review('d2', 'a', ['d1']), back('d2', verdict('approved')))).toBe('working');
  });

  it('is judged by a review that came back done, and by nothing else', () => {
    const base = [coder('d1'), back('d1', done), review('d2', 'a', ['d1'])];
    expect(statusOf(...base, back('d2', blocked))).toBe('blocked');
    expect(stateOf([START, ...base, back('d2', blocked)]).tasks[1].branch).toEqual({});
  });

  it('falls back to working when a coder finishes after the review, and then every area is still to review', () => {
    const events = [coder('d1'), back('d1', done), review('d2', 'a', ['d1']), back('d2', verdict('approved')), coder('d3'), back('d3', done)];
    expect(statusOf(...events)).toBe('working');
    expect(stateOf([START, ...events]).tasks[1].review).toEqual({ approved: [], toReview: ['a'], changes: [] });
  });

  it('forgets the approval of a step when a coder finishes that step again, and keeps the others', () => {
    const approved = (id, n) => [coder(id, n), back(id, done), review(`${id}r`, 'a', [id], 'step'), back(`${id}r`, verdict('approved'))];
    const tasks = stateOf([START, ...approved('d1', 1), ...approved('d2', 2), coder('d3', 2), back('d3', done)]).tasks[1];
    expect(Object.keys(tasks.steps)).toEqual(['step:1']);
  });

  it('is merged or closed, and that is the end', () => {
    expect(statusOf(coder('d1'), { type: 'merged', at: AT, task: 1, pr: 5, commit: 'abc1234' })).toBe('merged');
    expect(statusOf({ type: 'closed', at: AT, task: 1, why: 'w' })).toBe('closed');
  });
});

describe('the state of an RFC', () => {
  it('knows what each task waits on: the blockers that are neither merged nor closed', () => {
    expect(stateOf([START]).tasks[2].waitsOn).toEqual([1]);
    expect(stateOf([START, { type: 'merged', at: AT, task: 1, pr: 5, commit: 'abc1234' }]).tasks[2].waitsOn).toEqual([]);
  });

  it('knows the base, and a task has started when it has a dispatch, or has ended', () => {
    expect(stateOf([START]).base).toBe('main');
    expect(stateOf([START]).started).toBe(false);
    expect(stateOf([START, coder('d1')]).started).toBe(true);
    expect(stateOf([START, { type: 'closed', at: AT, task: 1, why: 'w' }]).started).toBe(true);
    expect(stateOf([START, { type: 'merged', at: AT, task: 1, pr: 5, commit: 'abc1234' }]).started).toBe(true);
  });

  it('lets a merged blocker release its task, and not a closed one, unless the person said so for that pair', () => {
    const merged = { type: 'merged', at: AT, task: 1, pr: 5, commit: 'abc1234' };
    const closed = { type: 'closed', at: AT, task: 1, why: 'w' };
    expect(stateOf([START, merged]).tasks[2].waitsOn).toEqual([]);
    expect(stateOf([START, closed]).tasks[2]).toMatchObject({ waitsOn: [1], closedBlockers: [1] });
    expect(stateOf([START, closed, { type: 'force', at: AT, task: 2, over: 1, said: 'Go on.' }]).tasks[2].waitsOn).toEqual([]);
    expect(stateOf([START, { type: 'force', at: AT, task: 2, over: 1, said: 'Go on.' }, closed]).tasks[2].waitsOn).toEqual([1]);
  });

});

describe('the state of an RFC, for a dispatch that was made again', () => {
  it('puts a dispatch that was made again out of the open ones, and shows it as replaced', () => {
    const again = { ...coder('d2'), replaces: 'd1' };
    const task = stateOf([START, coder('d1'), again]).tasks[1];
    expect(task.open.map(({ dispatch }) => dispatch)).toEqual(['d2']);
    expect(task.rounds.map(({ dispatch, replacedBy }) => [dispatch, replacedBy])).toEqual([['d1', 'd2'], ['d2', null]]);
    const late = stateOf([START, coder('d1'), again, back('d1', done)]).tasks[1];
    expect(late.rounds[0].outcome).toBe(null);
    expect(late.status).toBe('running');
  });

  it('keeps an open dispatch open when the one that replaces it names one that does not exist', () => {
    expect(stateOf([START, coder('d1'), { ...coder('d2'), replaces: 'd9' }]).tasks[1].open).toHaveLength(2);
  });

  it('keeps the first return of a dispatch, and does not let a replaced one come back at all', () => {
    const task = stateOf([START, coder('d1'), back('d1', done), back('d1', blocked), { ...coder('d2'), replaces: 'd1' }]).tasks[1];
    expect(task.rounds.map(({ dispatch, outcome, replacedBy }) => [dispatch, outcome, replacedBy])).toEqual([['d1', 'done', null], ['d2', null, null]]);
  });

  it('shows what a review of a step asked for, as changes', () => {
    const task = stateOf([START, coder('d1'), back('d1', done), review('d2', 'a', ['d1'], 'step'), back('d2', verdict('changes'))]).tasks[1];
    expect(task.review.changes).toEqual([{ dispatch: 'd2', of: 'step 1', findings: ['f'] }]);
  });

  it('does not take a name of Object for a dispatch', () => {
    expect(statusOf(coder('d1'), back('constructor', done))).toBe('running');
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
