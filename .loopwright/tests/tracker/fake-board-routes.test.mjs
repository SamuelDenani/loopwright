import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { startBoard, send } from '../support/fake-board.mjs';

let board;
beforeEach(async () => {
  board = await startBoard();
});
afterEach(() => board.close());

const makeCard = async (title) => (await send(board, 'POST', '/api/tasks', { title, detail: 'd' })).body.task;

describe('fake board cards', () => {
  it('lists the default statuses', async () => {
    const { body } = await send(board, 'GET', '/api/tasks/statuses');
    expect(body.statuses.map((s) => s.id)).toEqual(['todo', 'in_progress', 'blocked', 'in_review', 'done']);
  });

  it('creates a todo card, and answers the old one for an existing title', async () => {
    const first = await makeCard('Same');
    expect(first.status).toBe('todo');
    await send(board, 'POST', `/api/tasks/${first.id}`, { detail: 'edited' });
    const again = (await send(board, 'POST', '/api/tasks', { title: 'Same', detail: 'new' })).body.task;
    expect([again.id, again.detail]).toEqual([first.id, 'edited']);
    expect(board.book.cards).toHaveLength(1);
  });

  it('refuses an empty title', async () => {
    const res = await send(board, 'POST', '/api/tasks', { title: '  ' });
    expect([res.status, res.body.error]).toEqual([400, 'title_required']);
  });

  it('reads a card by id, exact title or title ignoring case, in the nested shape', async () => {
    const card = await makeCard('Some Title');
    for (const ref of [card.id, 'Some Title', 'some title']) {
      const { body } = await send(board, 'GET', `/api/tasks/${encodeURIComponent(ref)}`);
      expect(body.task.task.id).toBe(card.id);
      expect(body.task.subtasks).toEqual([]);
    }
    const missing = await send(board, 'GET', '/api/tasks/t-nope');
    expect([missing.status, missing.body.error]).toEqual([404, 'no_such_task']);
  });

  it('edits detail (trimmed) and replaces labels', async () => {
    const card = await makeCard('E');
    await send(board, 'POST', `/api/tasks/${card.id}`, { detail: '  hi  ', labels: ['rfc'] });
    expect(board.book.cards[0].card).toMatchObject({ detail: 'hi', labels: ['rfc'] });
    expect((await send(board, 'POST', '/api/tasks/t-nope', { detail: 'x' })).status).toBe(404);
  });
});

describe('fake board pieces and comments', () => {
  it('adds pieces with no identity by title, and edits notes, blockers and status', async () => {
    const card = await makeCard('P');
    const add = async (title) => (await send(board, 'POST', `/api/tasks/${card.id}/subtasks`, { title })).body.id;
    const [a, b] = [await add('Same'), await add('Same')];
    expect(a).not.toBe(b);
    const edit = { id: b, notes: 'n', blockedBy: [a, a, b, 's-unknown'], status: 'blocked' };
    expect((await send(board, 'POST', `/api/tasks/${card.id}/subtasks`, edit)).body.ok).toBe(true);
    expect(board.book.cards[0].pieces[1]).toMatchObject({ notes: 'n', blockedBy: [a], status: 'blocked' });
  });

  it('gives a piece no notes key until notes are written', async () => {
    const card = await makeCard('N');
    const id = (await send(board, 'POST', `/api/tasks/${card.id}/subtasks`, { title: 'x' })).body.id;
    const read = async () => (await send(board, 'GET', `/api/tasks/${card.id}`)).body.task.subtasks[0];
    expect('notes' in (await read())).toBe(false);
    await send(board, 'POST', `/api/tasks/${card.id}/subtasks`, { id, notes: 'file.md' });
    expect((await read()).notes).toBe('file.md');
  });

  it('refuses a piece edit that is wrong', async () => {
    const [one, two] = [await makeCard('One'), await makeCard('Two')];
    const id = (await send(board, 'POST', `/api/tasks/${one.id}/subtasks`, { title: 'x' })).body.id;
    const at = (card, body) => send(board, 'POST', `/api/tasks/${card.id}/subtasks`, body);
    expect((await at(two, { id, notes: 'x' })).body.reason).toBe('subtask_not_in_task');
    const gone = await at(one, { id: 's-nope' });
    expect([gone.status, gone.body.message, gone.body.reason]).toEqual([404, 'no_such_subtask', undefined]);
    expect((await at(one, { id, status: 'weird' })).body.message).toBe('unknown_status');
    expect((await at(one, { id, status: 'done' })).body.message).toBe('done_needs_session');
    expect((await at(one, { title: ' ' })).status).toBe(400);
  });

  it('refuses a status the board does not list until it is listed', async () => {
    const card = await makeCard('S');
    const id = (await send(board, 'POST', `/api/tasks/${card.id}/subtasks`, { title: 'x' })).body.id;
    const set = (status) => send(board, 'POST', `/api/tasks/${card.id}/subtasks`, { id, status });
    for (const status of ['backlog', 'abandoned']) {
      const refused = await set(status);
      expect([refused.status, refused.body.message]).toEqual([400, 'unknown_status']);
      board.book.statuses.push({ id: status, label: status });
      expect((await set(status)).body.ok).toBe(true);
      const read = (await send(board, 'GET', `/api/tasks/${card.id}`)).body.task.subtasks;
      expect(read.find((p) => p.id === id).status).toBe(status);
    }
  });
});

describe('fake board comments', () => {
  it('stores comments on a card or on one of its pieces, and refuses the rest', async () => {
    const card = await makeCard('C');
    const id = (await send(board, 'POST', `/api/tasks/${card.id}/subtasks`, { title: 'x' })).body.id;
    const say = (ref, body) => send(board, 'POST', `/api/tasks/${ref}/comments`, body);
    expect((await say(card.id, { author: 'l', body: 'hello', subtaskId: id })).body.ok).toBe(true);
    expect((await say(card.id, { author: 'l', body: ' ' })).body.reason).toBe('empty');
    expect((await say(card.id, { author: 'l', body: 'x', subtaskId: 's-no' })).body.reason).toBe('no_such_subtask');
    expect((await say('t-nope', { author: 'l', body: 'x' })).status).toBe(404);
    expect(board.book.cards[0].comments).toHaveLength(1);
  });

  it('lists comments with the piece only when there is one, and edits a comment by its id', async () => {
    const card = await makeCard('E');
    const piece = (await send(board, 'POST', `/api/tasks/${card.id}/subtasks`, { title: 'x' })).body.id;
    const say = (body) => send(board, 'POST', `/api/tasks/${card.id}/comments`, body);
    const one = (await say({ author: 'l', body: 'one' })).body.id;
    await say({ author: 'l', body: 'two', subtaskId: piece });
    const { comments } = (await send(board, 'GET', `/api/tasks/${card.id}`)).body.task;
    expect(comments).toMatchObject([{ id: one, taskId: card.id, body: 'one' }, { subtaskId: piece, body: 'two' }]);
    expect('subtaskId' in comments[0]).toBe(false);
    expect(await say({ id: one, body: ' edited ' })).toEqual({ status: 200, body: { ok: true } });
    expect(board.book.cards[0].comments[0].body).toBe('edited');
    expect([(await say({ id: 'c-nope', body: 'x' })).status, (await say({ id: one, body: ' ' })).status]).toEqual([400, 400]);
  });

  it('answers 404 for a route it does not model', async () => {
    expect((await send(board, 'POST', '/api/tasks/t-1/move', { index: 1 })).status).toBe(404);
  });
});
