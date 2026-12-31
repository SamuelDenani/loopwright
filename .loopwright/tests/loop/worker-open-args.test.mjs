import { describe, it, expect } from 'vitest';
import { nameOf, sessionArgs } from '../../loop/lib/worker/open-start.mjs';
import { isEvent, TYPES } from '../../loop/lib/ledger/valid.mjs';
import { stateOf } from '../../loop/lib/ledger/state.mjs';
import { callLoop, makeRepo } from './support.mjs';

const DISPATCH = { id: 'd14', task: 61, role: 'coder', step: { n: 2, of: 3 }, persona: { name: 'Vera' }, model: 'sonnet' };

describe('the arguments of agentop session claude', () => {
  it('name the persona, role, task and work, with the dispatch last', () => {
    expect(nameOf(DISPATCH)).toBe('Vera · coder · #61 step 2 · d14');
    expect(nameOf({ ...DISPATCH, step: undefined, role: 'reviewer', scope: 'branch', persona: undefined })).toBe('reviewer · #61 branch review · d14');
  });

  it('pass --task and --subtask only when both ids are the board\'s', () => {
    expect(sessionArgs({ cwd: '/w', dispatch: DISPATCH, rfc: 32 })).not.toContain('--task');
    expect(sessionArgs({ cwd: '/w', dispatch: { ...DISPATCH, task: 's-ab12' }, rfc: 32 })).not.toContain('--task');
    const args = sessionArgs({ cwd: '/w', dispatch: { ...DISPATCH, task: 's-ab12' }, rfc: 't-cd34' });
    expect(args.slice(args.indexOf('--task'), args.indexOf('--task') + 4)).toEqual(['--task', 't-cd34', '--subtask', 's-ab12']);
  });
});

describe('the worker event', () => {
  const line = { type: 'worker', at: 'x', dispatch: 'd1', cwd: '/w', state: 'opened', session: 's1' };

  it('is a line of the ledger with a known state, and keeps the last state of each dispatch', () => {
    expect(isEvent(line)).toBe(true);
    expect([{ ...line, state: 'gone' }, { ...line, dispatch: 'x' }, { ...line, cwd: undefined }].map(isEvent)).toEqual([false, false, false]);
    expect(stateOf([line, { ...line, state: 'waiting', session: undefined, why: 'full' }]).workers.d1).toMatchObject({ state: 'waiting', why: 'full' });
  });

  it('is not an event of loop ledger, which stays as it was', async () => {
    expect(TYPES).not.toContain('worker');
    const { code, out } = await callLoop(['ledger', 'worker', '--rfc', '12', '--input', '-'], { root: makeRepo({}), stdin: '{}' });
    expect(code).toBe(2);
    expect(out).not.toContain('worker|');
  });
});
