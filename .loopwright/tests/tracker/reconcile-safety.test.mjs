import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { queueFile } from '../../tracker/lib/queue.mjs';
import { boardCtx, rfcWithTasks, piece, posts } from './board-ctx.mjs';
import { bad, ok } from './fake-gh.mjs';
import { LIST, prOf, serve } from './fake-pulls.mjs';

const trailer = (ref) => `Loopwright-Task: agentask:${ref}`;
const reconcile = (board, rfc) => board.run('reconcile', rfc);
const comment = (board, ref, text) => board.run('comment', ref, '--body-file', board.file(text));
const lists = (calls) => calls.filter((call) => call.path.startsWith('pulls?')).map((call) => call.path.slice(-1));

// An RFC with two tasks, a comment waiting in the queue, and a board that is back.
async function queued(extra) {
  const board = await boardCtx();
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  const pulls = [prOf(11, { merged: true, body: trailer(made.tasks[0]) })];
  const calls = serve(board, pulls, extra);
  await board.fake.stop();
  await comment(board, made.tasks[1], 'waiting');
  return { board, calls, kept: readFileSync(queueFile(board.ctx), 'utf8'), ...made };
}

describe('reconcile when it cannot ask (A6)', () => {
  it('with GitHub unreachable: exit 3 and nothing changed, the board and the queue file as they were', async () => {
    const { board, kept, rfc, tasks } = await queued({ [`GET ${LIST}1`]: bad('gh: Bad Gateway (HTTP 502)') });
    await board.fake.restart();
    const before = posts(board).length;
    const result = await reconcile(board, rfc);
    expect([result.code, posts(board).length, readFileSync(queueFile(board.ctx), 'utf8'), piece(board, tasks[0]).status]).toEqual([3, before, kept, 'todo']);
  });

  it('with the board unreachable: exit 3, the queue file as it was, and GitHub not even asked', async () => {
    const { board, calls, kept, rfc } = await queued();
    const result = await reconcile(board, rfc);
    expect([result.code, readFileSync(queueFile(board.ctx), 'utf8'), lists(calls)]).toEqual([3, kept, []]);
  });
});

describe('reconcile and the queue', () => {
  it('replays it before it reads the card again, so what the queue finished is not finished twice', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    serve(board, [prOf(11, { merged: true, body: trailer(tasks[0]) })]);
    await board.fake.stop();
    expect((await board.run('finish', tasks[0], '--pr', '11')).out).toMatch(/^queued: finish/);
    await board.fake.restart();
    const result = await reconcile(board, rfc);
    expect([result.code, result.out, board.fake.book.filings.length, piece(board, tasks[0]).status]).toEqual([0, `${rfc}: the tracker and the PRs agree\n\nreplayed: finish ${tasks[0]} (PR #11)`, 1, 'done']);
  });
});

describe('reconcile reads the PRs page by page', () => {
  it('stops at the PR that is older than the card, and does not ask for a page after it', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One', 'Two');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    const filler = Array.from({ length: 100 }, (_, at) => prOf(100 + at, { body: 'nothing' }));
    const second = [prOf(11, { merged: true, body: trailer(tasks[1]) }), prOf(12, { merged: true, body: trailer(tasks[0]), updated: '2025-12-31T00:00:00Z' })];
    const calls = serve(board, [prOf(11, { merged: true, body: trailer(tasks[1]) })], { [`GET ${LIST}1`]: ok(filler), [`GET ${LIST}2`]: ok(second) });
    const result = await reconcile(board, rfc);
    expect([result.code, lists(calls), piece(board, tasks[0]).status, piece(board, tasks[1]).status]).toEqual([0, ['1', '2'], 'todo', 'done']);
  });
});
