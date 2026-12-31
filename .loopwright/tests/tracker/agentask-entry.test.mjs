import { describe, it, expect } from 'vitest';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { adapterFor } from '../../tracker/lib/adapter.mjs';
import { boardCtx, rfcWithTasks, piece } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';

const PR = 'https://github.com/o/r/pull/9';
const pull = ok({ number: 9, merged: true, base: { ref: 'feat/x' }, html_url: PR });

describe('a change of the board in two halves', () => {
  it('resolves with GitHub and this checkout alone, and applies with the board alone, from a checkout that has no RFC folder', async () => {
    const board = await boardCtx({ gh: { 'GET pulls/9': pull } });
    const { rfc, tasks, landing } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    const adapter = adapterFor('agentask', board.ctx);
    const seen = board.fake.requests.length;
    const entries = [
      await adapter.resolve('comment', tasks[0], { body: 'hello' }),
      await adapter.resolve('pr', tasks[0], { url: PR, state: 'ready' }),
      await adapter.resolve('block', tasks[0], { reason: 'waiting' }),
      await adapter.resolve('finish', tasks[0], { pr: 9 }),
    ];
    expect(board.fake.requests.length).toBe(seen);
    expect(entries.map(({ command, ref, card, piece: id, landing: land }) => [command, ref, card, id, land]))
      .toEqual(['comment', 'pr', 'block', 'finish'].map((command) => [command, tasks[0], rfc, tasks[0], command === 'comment' ? null : landing]));
    expect(entries[3].args).toEqual({ pr: 9, base: 'feat/x', session: { sessionId: 'sess-1' } });
    expect(entries.every(({ at }) => at === new Date(board.ctx.now()).toISOString())).toBe(true);

    rmSync(join(board.ctx.root, 'docs'), { recursive: true });
    for (const entry of entries) await adapter.apply(entry);
    expect(piece(board, tasks[0]).status).toBe('done');
    expect(board.fake.book.cards[0].comments.map((c) => c.body)).toEqual(['hello', 'Blocked: waiting']);
  });
});
