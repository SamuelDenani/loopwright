import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, makeRfc, addTask } from './board-ctx.mjs';

const pieces = (board) => board.fake.book.cards[0].pieces;
const named = (board, title) => pieces(board).filter((piece) => piece.title === title);
const index = (board) => JSON.parse(readFileSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'index.json'), 'utf8'));

describe('add-task on the board (A4)', () => {
  it('adds three tasks with an edge between two: three files, three pieces, the landing blocked by all', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const first = await addTask(board, rfc, 'First step', '--label', 'ops');
    const second = await addTask(board, rfc, 'Second step', '--blocked-by', first.out.split('\n')[0]);
    await addTask(board, rfc, 'Third step');
    const [a, b, c] = ['First step', 'Second step', 'Third step'].map((title) => named(board, title)[0]);
    const landing = named(board, 'Land on main')[0];
    expect(second.out).toBe(`${b.id}\n${board.fake.url}/tasks/${rfc}`);
    expect(pieces(board)).toHaveLength(4);
    expect([b.blockedBy, a.blockedBy, c.blockedBy]).toEqual([[a.id], [], []]);
    expect(landing.blockedBy).toEqual([a.id, b.id, c.id]);
    expect(a.notes).toBe('Approved text: docs/rfcs/my-rfc/tasks/01-first-step.md');
    expect(readdirSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks'))).toEqual(['01-first-step.md', '02-second-step.md', '03-third-step.md']);
    expect(index(board)).toMatchObject({ landing: landing.id, tasks: [{ ref: a.id, labels: ['ops'] }, { ref: b.id, blockedBy: [a.id] }, { ref: c.id }] });
    expect(board.calls.filter((call) => call.path === 'repo')).toHaveLength(1);
  });

  it('creates the landing piece before the first task, so the card never holds only finished pieces', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'Only step');
    expect(pieces(board).map((piece) => piece.title)).toEqual(['Land on main', 'Only step']);
  });

  it('is safe to repeat: the same title rewrites the text and keeps one piece', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'Step');
    await board.run('add-task', rfc, '--title', 'Step', '--body-file', board.file('A better text'));
    expect(pieces(board)).toHaveLength(2);
    expect(readFileSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks', '01-step.md'), 'utf8')).toBe('A better text');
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

describe('add-task on the board, refusals', () => {
  it('refuses a blocker that is not on the card, and an RFC without a folder, creating nothing', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const bad = await addTask(board, rfc, 'Step', '--blocked-by', 's-999999');
    expect([bad.code, /s-999999/.test(bad.out)]).toEqual([1, true]);
    const { card } = board.fake.addCard({ title: 'Bare idea', detail: 'x' });
    const bare = await addTask(board, card.id, 'Step');
    expect([bare.code, /tracker write/.test(bare.out)]).toEqual([1, true]);
    expect(pieces(board)).toHaveLength(0);
  });
});

describe('add-task after a lost answer (A5)', () => {
  it('a task whose answer was lost is adopted by the next run, not created twice', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'First');
    board.fake.dropNext();
    expect((await addTask(board, rfc, 'Second')).code).toBe(3);
    expect(named(board, 'Second')).toHaveLength(1);
    expect((await addTask(board, rfc, 'Second')).code).toBe(0);
    expect(named(board, 'Second')).toHaveLength(1);
    expect(index(board).tasks.map((task) => task.title)).toEqual(['First', 'Second']);
    expect(named(board, 'Land on main')[0].blockedBy).toHaveLength(2);
  });

  it('a landing piece whose answer was lost is adopted by the next run', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    board.fake.dropNext();
    expect((await addTask(board, rfc, 'First')).code).toBe(3);
    expect(pieces(board).map((piece) => piece.title)).toEqual(['Land on main']);
    expect((await addTask(board, rfc, 'First')).code).toBe(0);
    expect(pieces(board).map((piece) => piece.title)).toEqual(['Land on main', 'First']);
    expect(index(board).landing).toBe(pieces(board)[0].id);
  });
});
