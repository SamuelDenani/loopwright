import { describe, it, expect } from 'vitest';
import { DONE, T, back, coder, dispatch, fresh, persona, reviewer, written } from './ledger-written.mjs';
import { taskOf } from './ledger-support.mjs';

const TASKS = { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] };
const PLANNER = dispatch('d1', 2, { role: 'planner', persona: persona('Pia', 'builder') });
const stoppedOf = (events) => fresh(written([TASKS, ...events])).out.split('\n').filter((line) => line.includes('stopped after'));

describe('loop status says where a task with nothing open stopped (3)', () => {
  it('is a plan with no code yet', () => {
    expect(stoppedOf([PLANNER, back('d1', 3, { ...DONE, spec: 'docs/specs/issue-61.md', paths: ['src/checkout/**'] })])).toEqual(['  stopped after d1 planner, the plan: done, no code yet']);
  });

  it('is the last round with its step', () => {
    expect(stoppedOf([coder('d1', 2, 2), back('d1', 3, { ...DONE, commits: ['abc'] })])).toEqual(['  stopped after d1 coder, step 2: done']);
  });

  it('is the last round with its verdict, a review that asked for changes', () => {
    const events = [coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }), reviewer('d2', 4, ['d1']), back('d2', 5, { ...DONE, verdict: 'changes', findings: ['x'], criteria: [] })];
    expect(stoppedOf(events)).toEqual(['  stopped after d2 reviewer, branch review: done, verdict changes']);
  });

  it('is the last round that was not replaced, and it is said as data', () => {
    const events = [coder('d1', 2, 1), back('d1', 3, { ...DONE, commits: ['abc'] }), coder('d2', 4, 2), { ...coder('d3', 5, 2), replaces: 'd2' }, back('d3', 6, { ...DONE, commits: ['def'] })];
    expect(stoppedOf(events)).toEqual(['  stopped after d3 coder, step 2: done']);
    expect(JSON.parse(fresh(written([TASKS, ...events]), '--json').out).tasks[0].stopped).toBe('d3 coder, step 2: done');
  });

  it('is not said of a task that has a dispatch open, and is null in the data', () => {
    const events = [coder('d1', 2, 1)];
    expect(stoppedOf(events)).toEqual([]);
    expect(JSON.parse(fresh(written([TASKS, ...events]), '--json').out).tasks[0].stopped).toBeNull();
  });
});
