import { describe, it, expect } from 'vitest';
import { boardCtx, rfcWithTasks, piece, posts } from './board-ctx.mjs';

const PR = 'https://github.com/o/r/pull/9';
const pr = (board, ref, state, url = PR) => board.run('pr', ref, '--url', url, '--state', state);
const links = (board) => board.fake.book.cards[0].card.links ?? [];

describe('pr on the board', () => {
  it('A4: open, ready, open again with the same address makes one link, and in_review only while it is ready', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    await board.run('start', tasks[0]);
    const seen = [];
    for (const state of ['open', 'ready', 'open']) {
      expect((await pr(board, tasks[0], state)).code).toBe(0);
      seen.push(piece(board, tasks[0]).status);
    }
    expect(seen).toEqual(['in_progress', 'in_review', 'in_progress']);
    expect(links(board)).toMatchObject([{ url: PR, kind: 'pr' }]);
  });

  it('links another address as another link, and keeps a piece that is done as it is', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    piece(board, tasks[0]).status = 'done';
    await pr(board, tasks[0], 'ready');
    await pr(board, tasks[0], 'ready', `${PR}0`);
    expect([links(board).map((link) => link.url), piece(board, tasks[0]).status]).toEqual([[PR, `${PR}0`], 'done']);
  });

  it('for a card, works on the landing piece', async () => {
    const board = await boardCtx();
    const { rfc, landing } = await rfcWithTasks(board, 'One');
    expect((await pr(board, rfc, 'ready')).code).toBe(0);
    expect([piece(board, landing).status, links(board)]).toMatchObject(['in_review', [{ url: PR }]]);
  });

});

describe('pr run again', () => {
  it('a second run of the same call writes nothing', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    await pr(board, tasks[0], 'ready');
    const before = posts(board).length;
    expect((await pr(board, tasks[0], 'ready')).code).toBe(0);
    expect(posts(board).length).toBe(before);
  });

  it('after a lost answer on the link, the change is queued, and the second run replays it and adds no second link', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.dropNext();
    const lost = await pr(board, tasks[0], 'ready');
    expect([lost.code, lost.out.startsWith(`queued: pr ${tasks[0]}`)]).toEqual([0, true]);
    expect((await pr(board, tasks[0], 'ready')).code).toBe(0);
    expect([links(board).length, piece(board, tasks[0]).status]).toEqual([1, 'in_review']);
  });
});

describe('block on the board', () => {
  it('leaves the reason as a comment on the piece, then marks it blocked', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    const result = await board.run('block', tasks[0], '--reason', 'needs the API key');
    expect(result.code).toBe(0);
    expect(board.fake.book.cards[0].comments).toMatchObject([{ author: 'loopwright', body: 'Blocked: needs the API key', subtaskId: tasks[0] }]);
    expect(piece(board, tasks[0]).status).toBe('blocked');
  });

  it('a second run with the same reason adds no second comment, and another reason adds one', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    await board.run('block', tasks[0], '--reason', 'a');
    await board.run('block', tasks[0], '--reason', 'a');
    expect(board.fake.book.cards[0].comments).toHaveLength(1);
    await board.run('block', tasks[0], '--reason', 'b');
    expect(board.fake.book.cards[0].comments.map((c) => c.body)).toEqual(['Blocked: a', 'Blocked: b']);
  });

  it('a run that died between the comment and the status adds no second comment: the comment goes first', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.answerNext(/subtasks$/, 422, { ok: false, message: 'criteria_open' });
    expect((await board.run('block', tasks[0], '--reason', 'a')).code).toBe(1);
    expect([board.fake.book.cards[0].comments.length, piece(board, tasks[0]).status]).toEqual([1, 'todo']);
    expect((await board.run('block', tasks[0], '--reason', 'a')).code).toBe(0);
    expect([board.fake.book.cards[0].comments.length, piece(board, tasks[0]).status]).toEqual([1, 'blocked']);
  });

  it('refuses a piece that is done, and writes nothing', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    piece(board, tasks[0]).status = 'done';
    const before = posts(board).length;
    const result = await board.run('block', tasks[0], '--reason', 'a');
    expect([result.code, posts(board).length]).toEqual([1, before]);
  });
});
