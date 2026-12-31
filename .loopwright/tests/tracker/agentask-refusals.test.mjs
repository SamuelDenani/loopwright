import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, rfcWithTasks, piece } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';

const PULL = ok({ number: 9, merged: true, base: { ref: 'main' }, html_url: 'https://github.com/o/r/pull/9' });
const STAND = /the merge stands/i;

// Each refusal as the board words it: the code in `message`, in `reason`, or in `guard.code`.
const ON_PIECE = /subtasks$/;
const ON_FILING = /sessions$/;
const guard = (code, message, status) => ({ message: 'x', guard: { code, message, status } });
const CASES = [
  ['done_needs_session', ON_PIECE, 422, { message: 'done_needs_session' }, /no session/i],
  ['criteria_open', ON_PIECE, 422, { message: 'criteria_open' }, /criteria.*open/i],
  ['criteria_unverified', ON_PIECE, 422, { message: 'criteria_unverified' }, /criteria.*verified/i],
  ['unknown_status', ON_PIECE, 400, { message: 'unknown_status' }, /does not know a status/i],
  ['a guard, 422', ON_PIECE, 422, guard('ci_red', 'CI is red on this card', 422), /ci_red.*CI is red on this card/],
  ['a guard, 409', ON_PIECE, 409, guard('frozen', 'The card is frozen', 409), /frozen.*The card is frozen/],
  ['wrong_delivery', ON_FILING, 404, { reason: 'wrong_delivery' }, /another card/i],
  ['blocked', ON_FILING, 422, { reason: 'blocked', blockedBy: ['s-aaa', 's-bbb'] }, /waiting.*s-aaa, s-bbb/i],
  ['no_such_conversation', ON_FILING, 422, { reason: 'no_such_conversation' }, /does not know this conversation/i],
  ['conversation_in_fleet', ON_FILING, 422, { reason: 'conversation_in_fleet' }, /live session/i],
  ['a code nobody knows', ON_PIECE, 422, { message: 'brand_new_code' }, /brand_new_code/],
];

describe('the refusals of the board (A7)', () => {
  it.each(CASES)('%s: its meaning in one line, exit 1, and for finish a note that the merge stands', async (_name, path, status, body, meaning) => {
    const board = await boardCtx({ gh: { 'GET pulls/9': PULL } });
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    board.fake.answerNext(path, status, { ok: false, ...body });
    const result = await board.run('finish', tasks[0], '--pr', '9');
    expect(result.code).toBe(1);
    expect(result.out).toMatch(meaning);
    expect(result.out).toMatch(STAND);
    expect(result.out.trim().split('\n')).toHaveLength(1);
    expect(piece(board, tasks[0]).status).not.toBe('done');
  });

  it.each(['toString', 'constructor', '__proto__'])('a code named like a key of every object, %s, is printed as it came', async (code) => {
    const board = await boardCtx({ gh: { 'GET pulls/9': PULL } });
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    board.fake.answerNext(ON_PIECE, 422, { ok: false, message: code });
    const result = await board.run('finish', tasks[0], '--pr', '9');
    expect(result.out).toContain(`HTTP 422: ${code}`);
    expect(result.out).not.toMatch(/function|native code|\[object/);
  });

  it('a refusal on another command has its meaning and no note about a merge', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.answerNext(ON_PIECE, 422, { ok: false, message: 'criteria_open' });
    const result = await board.run('pr', tasks[0], '--url', 'https://github.com/o/r/pull/9', '--state', 'ready');
    expect([result.code, /criteria.*open/i.test(result.out), STAND.test(result.out)]).toEqual([1, true, false]);
  });
});

describe('what the adapter never does (A8)', () => {
  it('has no delete, takeover or open-subtasks override in its code', () => {
    const dirs = ['adapters', 'lib'].map((dir) => join(import.meta.dirname, '..', '..', 'tracker', dir));
    const files = dirs.flatMap((dir) => readdirSync(dir).filter((name) => /^(agentask|board-lease|holder|refusals)/.test(name)).map((name) => join(dir, name)));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/takeover|allowOpenSubtasks|\bforce\b|DELETE|remove:/);
  });
});
