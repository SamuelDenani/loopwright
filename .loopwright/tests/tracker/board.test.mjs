import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { startBoard } from '../support/fake-board.mjs';
import { createBoard, BoardRefusal } from '../../tracker/lib/board.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';

let fake;
let board;
beforeEach(async () => {
  fake = await startBoard();
  board = createBoard({ url: fake.url, fetch });
});
afterEach(() => fake.close());

describe('board methods against the fake', () => {
  it('reads the version and the statuses as { id, label }', async () => {
    expect(await board.version()).toBe('2.275.0');
    const statuses = await board.statuses();
    expect(statuses[0]).toEqual({ id: 'backlog', label: 'backlog' });
    expect(statuses).toHaveLength(7);
  });

  it('creates a card, edits it and reads it back in the nested shape', async () => {
    const card = await board.createCard({ title: 'o/r: RFC', detail: 'first' });
    await board.editCard(card.id, { detail: 'second', labels: ['rfc'] });
    const read = await board.card(card.id);
    expect(read.card).toMatchObject({ id: card.id, title: 'o/r: RFC', detail: 'second', labels: ['rfc'] });
    expect([read.pieces, read.sessions, read.comments]).toEqual([[], [], []]);
  });

  it('adds pieces, edits them and comments on the card and on a piece', async () => {
    const card = await board.createCard({ title: 'T', detail: '' });
    const [a, b] = [await board.addPiece(card.id, 'A'), await board.addPiece(card.id, 'B')];
    await board.editPiece(card.id, b, { notes: 'file.md', blockedBy: [a], status: 'blocked' });
    await board.comment(card.id, { author: 'loopwright', body: 'hello' });
    await board.comment(card.id, { author: 'loopwright', body: 'on b', subtaskId: b });
    const { pieces } = await board.card(card.id);
    expect(pieces[1]).toMatchObject({ id: b, notes: 'file.md', blockedBy: [a], status: 'blocked' });
    expect(fake.book.cards[0].comments).toHaveLength(2);
  });

  it('only sends what it was asked to send, as JSON, with the id encoded', async () => {
    await expect(board.card('../x y')).rejects.toBeInstanceOf(BoardRefusal);
    await board.editPiece('t-1', 's-1', { notes: 'n', remove: true, force: true }).catch(() => {});
    expect(fake.requests[0].path).toBe('/api/tasks/..%2Fx%20y');
    expect(fake.requests[1].body).toEqual({ id: 's-1', notes: 'n' });
    expect(fake.requests[1].body.remove).toBeUndefined();
  });
});

describe('board comments', () => {
  it('reads the comments of a card and edits one by its id', async () => {
    const card = await board.createCard({ title: 'T', detail: '' });
    const id = await board.comment(card.id, { author: 'loopwright', body: 'first' });
    expect((await board.card(card.id)).comments).toMatchObject([{ id, body: 'first' }]);
    await board.editComment(card.id, id, 'second');
    expect(fake.book.cards[0].comments[0].body).toBe('second');
    const error = await board.editComment(card.id, 'c-nope', 'x').catch((e) => e);
    expect(error.status).toBe(400);
  });
});

describe('board address', () => {
  it('does not double the slash of an address that ends with one', async () => {
    await createBoard({ url: `${fake.url}/`, fetch }).version();
    expect(fake.requests[0].path).toBe('/api/version');
  });
});

describe('board refusals', () => {
  it('turns a 404 of the board into a refusal with the reason and the body', async () => {
    const error = await board.card('t-nope').catch((e) => e);
    expect(error).toBeInstanceOf(BoardRefusal);
    expect(error).toBeInstanceOf(TrackerError);
    expect([error.code, error.status, error.reason, error.body]).toEqual([1, 404, 'no_such_task', { error: 'no_such_task' }]);
    expect(error.message).toContain('no_such_task');
  });

  it('reads the reason of a piece refusal and an ok:false with nothing else', async () => {
    const card = await board.createCard({ title: 'T', detail: '' });
    const id = await board.addPiece(card.id, 'A');
    const other = await board.createCard({ title: 'U', detail: '' });
    const wrong = await board.editPiece(other.id, id, { notes: 'x' }).catch((e) => e);
    expect([wrong.status, wrong.reason]).toEqual([422, 'subtask_not_in_task']);
    const done = await board.editPiece(card.id, id, { status: 'done' }).catch((e) => e);
    expect(done.reason).toBe('done_needs_session');
    const bare = await board.editCard('t-nope', { detail: 'x' }).catch((e) => e);
    expect([bare.status, bare.reason]).toEqual([404, 'refused']);
  });
});

describe('board transport', () => {
  it('names the address when nothing listens, then works again when it is back', async () => {
    await fake.stop();
    const error = await board.version().catch((e) => e);
    expect([error.code, error.message.includes(fake.url), error.message.includes('refused')]).toEqual([3, true, true]);
    await fake.restart();
    expect(await board.version()).toBe('2.275.0');
  });

  it('treats an HTML answer as another server and a redirect as not followed', async () => {
    fake.mode = 'html';
    const html = await board.version().catch((e) => e);
    expect([html.code, html.message.includes('not JSON')]).toEqual([3, true]);
    fake.mode = 'redirect';
    const moved = await board.version().catch((e) => e);
    expect([moved.code, moved.message.includes('redirect'), fake.requests.length]).toEqual([3, true, 2]);
  });

  it('gives up on a board that never answers', async () => {
    fake.mode = 'silent';
    const slow = createBoard({ url: fake.url, fetch, timeoutMs: 100 });
    const error = await slow.version().catch((e) => e);
    expect([error.code, error.message.includes('no answer')]).toEqual([3, true]);
  });
});
