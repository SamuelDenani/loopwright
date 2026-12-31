import { describe, it, expect } from 'vitest';
import { fixRoundsOf, roundsText } from '../../loop/lib/ledger/rounds.mjs';

const round = (role, key, outcome = 'done') => ({ role, key, outcome });

describe('the fix rounds of a task (A5)', () => {
  it('are the coders that came back done on a step that already had one, and on a fix', () => {
    const rounds = [
      round('planner', 'planner'), round('coder', 'step:1'), round('reviewer', 'step:1'), round('coder', 'step:1'),
      round('coder', 'step:2', 'blocked'), round('coder', 'step:2'), round('coder', 'fix'), round('coder', 'fix'),
    ];
    expect(fixRoundsOf(rounds)).toBe(3);
  });

  it('count no dispatch that did not come back done, and none of a first coder', () => {
    expect(fixRoundsOf([round('coder', 'step:1', 'blocked'), round('coder', 'step:1', null), round('coder', 'step:1')])).toBe(0);
  });

  it('are said apart from the dispatches', () => {
    expect(roundsText([round('coder', 'step:1')])).toBe('1 dispatch, 0 fix rounds');
    expect(roundsText([round('coder', 'fix'), round('coder', 'fix')])).toBe('2 dispatches, 2 fix rounds');
    expect(roundsText([round('coder', 'step:1'), round('coder', 'step:1')])).toBe('2 dispatches, 1 fix round');
  });
});
