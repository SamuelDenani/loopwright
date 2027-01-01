import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { addTask, boardCtx, rfcIndex, rfcWithTasks, piece, posts } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';

const pull = (base) => ok({ number: 9, merged: true, base: { ref: base }, html_url: 'https://github.com/o/r/pull/9' });
const finish = (board, ref) => board.run('finish', ref, '--pr', '9');
const cardStatus = (board) => board.fake.book.cards[0].card.status;

async function twoTasks(base) {
  const board = await boardCtx({ gh: { 'GET pulls/9': pull(base) } });
  const rfc = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  return { board, ...rfc };
}

describe('finish the RFC on the board (A6)', () => {
  it('the last task closes and the card stays open, and the RFC closes the landing piece and the card with it', async () => {
    const { board, rfc, tasks, landing } = await twoTasks('main');
    for (const task of tasks) expect((await finish(board, task)).code).toBe(0);
    expect([cardStatus(board), piece(board, landing).status]).toEqual(['in_progress', 'todo']);
    expect((await finish(board, rfc)).code).toBe(0);
    expect([cardStatus(board), piece(board, landing).status]).toEqual(['done', 'done']);
  });

  it('the landing piece by its own id is the same as the card', async () => {
    const { board, tasks, landing } = await twoTasks('main');
    for (const task of tasks) await finish(board, task);
    expect((await finish(board, landing)).code).toBe(0);
    expect(cardStatus(board)).toBe('done');
  });

  it('with a PR that was merged elsewhere is refused, and the board gets nothing', async () => {
    const { board, rfc, tasks, landing } = await twoTasks('feat/x');
    for (const task of tasks) await finish(board, task);
    const before = board.fake.requests.length;
    const result = await finish(board, rfc);
    expect([result.code, result.out.includes('feat/x'), result.out.includes('main'), board.fake.requests.length]).toEqual([1, true, true, before]);
    expect([cardStatus(board), piece(board, landing).status]).toEqual(['in_progress', 'todo']);
  });

  it('with tasks still open is refused by the board, and says which ones', async () => {
    const { board, rfc, tasks } = await twoTasks('main');
    await finish(board, tasks[0]);
    const before = posts(board).length;
    const result = await finish(board, rfc);
    expect([result.code, result.out.includes(tasks[1]), result.out.includes(tasks[0]), posts(board).length - before]).toEqual([1, true, false, 1]);
  });
});

describe('the landing piece taken off the board', () => {
  const without = (board, landing) => {
    const entry = board.fake.book.cards[0];
    entry.pieces = entry.pieces.filter((p) => p.id !== landing);
  };

  it('refuses a task and the RFC, with the merge standing and the way back, and writes nothing', async () => {
    const { board, rfc, tasks, landing } = await twoTasks('main');
    without(board, landing);
    const before = posts(board).length;
    for (const ref of [tasks[0], rfc]) {
      const result = await finish(board, ref);
      expect(result.code).toBe(1);
      expect(result.out).toMatch(/the merge stands/i);
      expect(result.out).toContain(landing);
      expect(result.out).toMatch(/tracker add-task .*same title and text/i);
    }
    expect([posts(board).length, piece(board, tasks[0]).status]).toEqual([before, 'todo']);
  });

  it('refuses a task when the index of the RFC names no landing piece', async () => {
    const { board, tasks } = await twoTasks('main');
    const path = join(board.ctx.root, 'docs/rfcs/my-rfc/index.json');
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), landing: undefined }));
    const before = posts(board).length;
    const result = await finish(board, tasks[0]);
    expect([result.code, posts(board).length]).toEqual([1, before]);
    expect(result.out).toMatch(/names no piece .*tracker add-task/);
  });

  it('is made again by add-task for a task the RFC has, and then finish passes and the card stays open', async () => {
    const { board, rfc, tasks, landing } = await twoTasks('main');
    without(board, landing);
    expect((await finish(board, tasks[0])).code).toBe(1);
    expect((await addTask(board, rfc, 'One')).code).toBe(0);
    const made = rfcIndex(board).landing;
    expect(made).not.toBe(landing);
    for (const task of tasks) expect((await finish(board, task)).code).toBe(0);
    expect([cardStatus(board), piece(board, made).status, piece(board, made).blockedBy]).toEqual(['in_progress', 'todo', tasks]);
  });
});
