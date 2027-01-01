import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, makeRfc, addTask, pieces, named, rfcIndex as index } from './board-ctx.mjs';

describe('add-task run again', () => {
  it('is safe to repeat: the same title with the same text keeps one piece and one file', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const first = await addTask(board, rfc, 'Step', '--label', 'ops');
    const again = await addTask(board, rfc, 'Step', '--label', 'ops');
    expect(again).toEqual(first);
    expect(pieces(board)).toHaveLength(2);
    expect(readdirSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks'))).toEqual(['01-step.md']);
  });

  it('rewrites the file of a task whose file went missing, when the same title comes again', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'Step');
    const path = join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks', '01-step.md');
    rmSync(path);
    expect((await addTask(board, rfc, 'Step')).code).toBe(0);
    expect(readFileSync(path, 'utf8')).toBe('Text of Step');
  });

});

describe('add-task run again, other texts and titles', () => {
  it('refuses the same title with another text, naming the task and its file, and writes nothing', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const id = (await board.run('add-task', rfc, '--title', 'Docs', '--body-file', board.file('docs for module A'))).out.split('\n')[0];
    const before = board.fake.requests.length;
    const result = await board.run('add-task', rfc, '--title', 'Docs', '--body-file', board.file('docs for module B'));
    expect([result.code, result.out.includes(id), result.out.includes('tasks/01-docs.md')]).toEqual([1, true, true]);
    expect(result.out).toMatch(/another title|edit/);
    expect(readFileSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks', '01-docs.md'), 'utf8')).toBe('docs for module A');
    expect(board.fake.requests.slice(before).filter((r) => r.method === 'POST')).toEqual([]);
  });

  it('trims the title, so a lost answer is adopted by the next run', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'First');
    board.fake.dropNext();
    const text = board.file('Text of Second');
    const run = () => board.run('add-task', rfc, '--title', 'Second ', '--body-file', text);
    expect((await run()).code).toBe(3);
    expect((await run()).code).toBe(0);
    expect(pieces(board).map((piece) => piece.title)).toEqual(['Land on main', 'First', 'Second']);
    expect(index(board).tasks[1].title).toBe('Second');
  });

  it('adopts a piece with the same title that the index does not know yet', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const loose = board.fake.addPiece(board.fake.book.cards[0], 'Step');
    await addTask(board, rfc, 'Step');
    expect(named(board, 'Step').map((piece) => piece.id)).toEqual([loose.id]);
    expect(index(board).tasks[0].ref).toBe(loose.id);
  });

});

describe('add-task and the landing piece', () => {
  it('refuses the landing piece as a blocker, creating nothing', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'A');
    const landing = named(board, 'Land on main')[0].id;
    const result = await addTask(board, rfc, 'B', '--blocked-by', landing);
    expect([result.code, /landing/.test(result.out), pieces(board)]).toEqual([1, true, expect.toSatisfy((list) => list.length === 2)]);
  });

  it('keeps what already blocks the landing piece and adds the tasks', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'A');
    const extra = board.fake.addPiece(board.fake.book.cards[0], 'Added by hand');
    const landing = named(board, 'Land on main')[0];
    landing.blockedBy = [extra.id];
    const b = (await addTask(board, rfc, 'B')).out.split('\n')[0];
    expect(landing.blockedBy).toEqual([extra.id, named(board, 'A')[0].id, b]);
  });

  it('makes a new landing piece when a person removed it from the board, blocked by every task', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const a = (await addTask(board, rfc, 'A')).out.split('\n')[0];
    board.fake.book.cards[0].pieces = pieces(board).filter((piece) => piece.title !== 'Land on main');
    const b = (await addTask(board, rfc, 'B')).out.split('\n')[0];
    const landing = named(board, 'Land on main');
    expect([landing.length, landing[0].blockedBy, index(board).landing]).toEqual([1, [a, b], landing[0].id]);
  });

  it('refuses a task of the index that the board no longer has, naming it, and writes nothing', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const id = (await addTask(board, rfc, 'Gone')).out.split('\n')[0];
    board.fake.book.cards[0].pieces = board.fake.book.cards[0].pieces.filter((piece) => piece.id !== id);
    const before = board.fake.requests.length;
    const result = await addTask(board, rfc, 'Gone');
    expect([result.code, result.out.includes(id)]).toEqual([1, true]);
    expect(board.fake.requests.slice(before).filter((r) => r.method === 'POST')).toEqual([]);
  });
});
