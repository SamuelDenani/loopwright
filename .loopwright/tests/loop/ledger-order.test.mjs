import { describe, it, expect } from 'vitest';
import { goesBefore, orderOf } from '../../loop/lib/ledger/order.mjs';

const at = '2026-01-01T00:00:00.000Z';
/** A task with these dispatches, `[role, at]`, in the order that they were made. */
function made(id, ...sent) {
  const dispatches = Object.fromEntries(sent.map(([role, when], index) => [`${id}-${index}`, { role, at: when }]));
  return [{ id, dispatches: Object.keys(dispatches) }, { dispatches }];
}
const key = (id, rfc, ...sent) => { const [task, state] = made(id, ...sent); return orderOf(task, state, rfc); };

describe('the order of tasks that hold a place', () => {
  it('goes by the first coder, not the last, of a task that has two', () => {
    expect(key(1, 7, ['planner', '2026-01-01T00:00:01.000Z'], ['coder', '2026-01-01T00:00:02.000Z'], ['coder', '2026-01-01T00:00:09.000Z']))
      .toBe('0|2026-01-01T00:00:02.000Z|000000007|000000001');
  });

  it('goes by the first dispatch, not the last, of a task that has only plans', () => {
    expect(key(1, 7, ['planner', '2026-01-01T00:00:03.000Z'], ['planner', '2026-01-01T00:00:08.000Z']))
      .toBe('1|2026-01-01T00:00:03.000Z|000000007|000000001');
  });

  it('puts a task with a coder before one with only a plan, however late the coder came', () => {
    expect(goesBefore(key(1, 7, ['coder', '2026-02-01T00:00:00.000Z']), key(2, 7, ['planner', at]))).toBe(true);
  });

  it('breaks a tie of time and role by the RFC first, then by the task: a lower RFC with a higher task id goes first', () => {
    const lower = key(9, 1, ['coder', at]);
    const higher = key(3, 2, ['coder', at]);
    expect(goesBefore(lower, higher)).toBe(true);
    expect(goesBefore(higher, lower)).toBe(false);
    expect(goesBefore(key(3, 1, ['coder', at]), key(9, 1, ['coder', at]))).toBe(true);
  });
});
