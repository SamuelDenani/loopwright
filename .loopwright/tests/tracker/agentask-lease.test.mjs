import { describe, it, expect } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { boardCtx, rfcWithTasks, piece, posts } from './board-ctx.mjs';
import { cloneCtx, worktreeCtx } from './clones.mjs';

const MINUTE = 60_000;
const lease = (board) => board.fake.book.cards[0].card.claim;
const NAME = /^loopwright o\/r [0-9a-f]{8}$/;

describe('start on the board', () => {
  it('A1: leases the card for 30 minutes under the name of the clone, starts the piece, and a worktree of the same clone is the same holder', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One', 'Two');
    const other = worktreeCtx(board);
    const first = await board.run('start', tasks[0]);
    const { by, at, expiresAt } = lease(board);
    expect([first.code, by, Date.parse(expiresAt) - Date.parse(at)]).toEqual([0, expect.stringMatching(NAME), 30 * MINUTE]);
    expect([piece(board, tasks[0]).status, board.fake.book.cards[0].card.status]).toEqual(['in_progress', 'in_progress']);
    const second = await main(['start', tasks[1]], other);
    expect([second.code, lease(board).by, piece(board, tasks[1]).status]).toEqual([0, by, 'in_progress']);
  });

  it('A2: another clone is refused with who holds it and until when, and nothing but the refused lease was sent', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One', 'Two');
    const clone = cloneCtx(board);
    await board.run('start', tasks[0]);
    const held = lease(board);
    const before = posts(board).length;
    const refused = await main(['start', tasks[1]], clone);
    expect(refused.code).toBe(1);
    expect(refused.out).toContain(held.by);
    expect(refused.out).toContain(held.expiresAt);
    expect(posts(board).slice(before).map((request) => request.path)).toEqual([`/api/tasks/${rfc}/claim`]);
    expect([lease(board), piece(board, tasks[1]).status]).toEqual([held, 'todo']);
  });

});

describe('start that is not for a free task', () => {
  it('starts a card with a lease and nothing else, and says so again on a second run with the lease renewed', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One');
    const before = posts(board).length;
    expect((await board.run('start', rfc)).code).toBe(0);
    board.advance(10 * MINUTE);
    expect((await board.run('start', rfc)).code).toBe(0);
    expect(posts(board).slice(before).map((request) => request.path)).toEqual([`/api/tasks/${rfc}/claim`, `/api/tasks/${rfc}/claim`]);
    expect([Date.parse(lease(board).expiresAt) - Date.parse(lease(board).at), piece(board, tasks[0]).status]).toEqual([30 * MINUTE, 'todo']);
  });

  it.each(['done', 'abandoned', 'a_custom_one'])('refuses a piece that is %s and writes nothing', async (status) => {
    const board = await boardCtx();
    board.fake.book.statuses.push({ id: 'abandoned', label: 'abandoned' });
    const { tasks } = await rfcWithTasks(board, 'One');
    piece(board, tasks[0]).status = status;
    const before = posts(board).length;
    const result = await board.run('start', tasks[0]);
    expect([result.code, result.out.includes(status), posts(board).length]).toEqual([1, true, before]);
  });

  it.each(['done', 'abandoned'])('refuses a piece of a card that is %s, before the lease', async (status) => {
    const board = await boardCtx();
    board.fake.book.statuses.push({ id: 'abandoned', label: 'abandoned' });
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.book.cards[0].card.status = status;
    const before = posts(board).length;
    const result = await board.run('start', tasks[0]);
    expect([result.code, result.out.includes(status), posts(board).length, piece(board, tasks[0]).status]).toEqual([1, true, before, 'todo']);
  });

  it('running start again for a piece that is in progress writes the lease only', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One');
    await board.run('start', tasks[0]);
    const before = posts(board).length;
    expect((await board.run('start', tasks[0])).code).toBe(0);
    expect(posts(board).slice(before).map((request) => request.path)).toEqual([`/api/tasks/${rfc}/claim`]);
  });
});

describe('renew and release on the board', () => {
  it('A3: a lease lost to somebody else is refused: finish the step, start no other', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One', 'Two');
    const clone = cloneCtx(board);
    await board.run('start', tasks[0]);
    board.advance(31 * MINUTE);
    expect((await main(['start', tasks[1]], clone)).code).toBe(0);
    const taken = lease(board);
    const result = await board.run('renew', rfc);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/finish the current step/i);
    expect(result.out).toMatch(/start no other/i);
    expect([result.out.includes(taken.by), result.out.includes(taken.expiresAt), lease(board)]).toEqual([true, true, taken]);
  });

  it('renews a lease of its own for another 30 minutes, from a card or a piece', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One');
    await board.run('start', tasks[0]);
    for (const ref of [rfc, tasks[0]]) {
      board.advance(10 * MINUTE);
      expect((await board.run('renew', ref)).code).toBe(0);
      expect(Date.parse(lease(board).expiresAt) - Date.parse(lease(board).at)).toBe(30 * MINUTE);
    }
  });

  it('releases its own lease, again with nothing to release, and never another clone lease', async () => {
    const board = await boardCtx();
    const { rfc, tasks } = await rfcWithTasks(board, 'One');
    const clone = cloneCtx(board);
    await board.run('start', tasks[0]);
    const held = lease(board);
    const refused = await main(['release', rfc], clone);
    expect([refused.code, refused.out.includes(held.by), lease(board)]).toEqual([1, true, held]);
    expect((await board.run('release', tasks[0])).code).toBe(0);
    expect([lease(board), (await board.run('release', rfc)).code]).toEqual([undefined, 0]);
  });
});
