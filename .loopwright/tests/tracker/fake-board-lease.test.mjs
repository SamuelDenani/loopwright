import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { startBoard, send } from '../support/fake-board.mjs';

const clock = { at: Date.parse('2026-01-01T00:00:00Z') };
let board;
let card;
let piece;
beforeEach(async () => {
  board = await startBoard({ now: () => clock.at });
  card = (await send(board, 'POST', '/api/tasks', { title: 'C' })).body.task.id;
  piece = (await send(board, 'POST', `/api/tasks/${card}/subtasks`, { title: 'P' })).body.id;
});
afterEach(() => board.close());

const at = (verb, body, ref = card) => send(board, 'POST', `/api/tasks/${ref}/${verb}`, body);
const piece0 = () => board.book.cards[0].pieces[0];

describe('fake board lease', () => {
  it('leases for the asked time, renews for the same holder, and names the holder and the end to another', async () => {
    const first = await at('claim', { by: 'a', leaseMs: 60_000 });
    expect(first.body.task.claim).toEqual({ by: 'a', at: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T00:01:00.000Z' });
    clock.at += 30_000;
    expect((await at('claim', { by: 'a', leaseMs: 60_000 })).body.task.claim.expiresAt).toBe('2026-01-01T00:01:30.000Z');
    const held = await at('claim', { by: 'b', leaseMs: 60_000 });
    expect([held.status, held.body]).toEqual([409, { ok: false, reason: 'held', heldBy: 'a', until: '2026-01-01T00:01:30.000Z' }]);
  });

  it('frees an expired lease for anybody, and gives it back only to its holder', async () => {
    await at('claim', { by: 'a', leaseMs: 60_000 });
    const other = await at('claim', { by: 'b', release: true });
    expect([other.status, other.body.reason, other.body.heldBy]).toEqual([409, 'other', 'a']);
    expect((await at('claim', { by: 'a', release: true })).body).toEqual({ ok: true });
    expect((await at('claim', { by: 'b', release: true })).body).toEqual({ ok: true });
    await at('claim', { by: 'a', leaseMs: 60_000 });
    clock.at += 61_000;
    expect((await at('claim', { by: 'b', leaseMs: 60_000 })).body.task.claim.by).toBe('b');
  });

  it.each(['owner', 'you', 'dono', 'flow:engine', ' Owner '])('refuses %j as holder or author', async (name) => {
    const claim = await at('claim', { by: name });
    expect([claim.status >= 400, claim.body.error]).toEqual([true, 'reserved_actor']);
    expect((await at('comments', { author: name, body: 'x' })).body.error).toBe('reserved_actor');
    expect(board.book.cards[0].card.claim).toBeUndefined();
  });

  it('refuses an unknown card', async () => {
    expect((await at('claim', { by: 'a' }, 't-nope')).status).toBe(404);
  });
});

describe('fake board links', () => {
  it('appends every link, the same address twice making two, and reads them on the card', async () => {
    await at('links', { url: 'https://github.com/o/r/pull/1', label: 'PR', kind: 'pr' });
    await at('links', { url: 'https://github.com/o/r/pull/1' });
    expect(board.book.cards[0].card.links).toMatchObject([{ url: 'https://github.com/o/r/pull/1', label: 'PR', kind: 'pr' }, { url: 'https://github.com/o/r/pull/1' }]);
    expect((await at('links', { url: 'ftp://x' })).status).toBe(400);
  });
});

describe('fake board sessions', () => {
  it('files a session on a piece, moves the unstarted piece and card, and moves the session when filed again', async () => {
    board.addSession('sess-1', 'conv-1');
    const other = (await at('subtasks', { title: 'Q' })).body.id;
    expect((await at('sessions', { sessionId: 'sess-1', subtaskId: piece })).body).toEqual({ ok: true });
    expect([piece0().status, board.book.cards[0].card.status]).toEqual(['in_progress', 'in_progress']);
    const moved = await at('sessions', { sessionId: 'sess-1', subtaskId: other });
    expect(moved.body.movedFrom).toEqual({ taskId: card, subtaskId: piece });
    const read = (await send(board, 'GET', `/api/tasks/${card}`)).body.task;
    expect(read.sessions).toEqual([{ id: 'sess-1', conversationId: 'conv-1', subtaskId: other }]);
  });

  it.each([
    ['both ids', { sessionId: 'sess-1', conversationId: 'conv-2' }, 400, 'session_or_conversation'],
    ['a session the board does not have', { sessionId: 'sess-9' }, 404, 'no_such_session'],
    ['a conversation that nobody knows', { conversationId: 'conv-9' }, 422, 'no_such_conversation'],
    ['a conversation that is a live session', { conversationId: 'conv-1' }, 422, 'conversation_in_fleet'],
  ])('refuses %s', async (_name, body, status, reason) => {
    board.addSession('sess-1', 'conv-1');
    board.addConversation('conv-2');
    const answer = await at('sessions', { ...body, subtaskId: piece });
    expect([answer.status, answer.body.reason]).toEqual([status, reason]);
    expect(board.book.filings).toEqual([]);
  });

  it('answers conversation_in_fleet with the session to use, and files a historical conversation by its id', async () => {
    board.addSession('sess-1', 'conv-1');
    board.addConversation('conv-2');
    expect((await at('sessions', { conversationId: 'conv-1', subtaskId: piece })).body.sessionId).toBe('sess-1');
    expect((await at('sessions', { conversationId: 'conv-2', subtaskId: piece })).body.ok).toBe(true);
    expect(board.book.filings).toMatchObject([{ id: 'hist:conv-2', conversationId: 'conv-2', subtaskId: piece }]);
  });

  it('refuses a piece that waits for another, one of another card, and one that does not exist', async () => {
    board.addSession('sess-1');
    const waits = (await at('subtasks', { title: 'W' })).body.id;
    await at('subtasks', { id: waits, blockedBy: [piece] });
    const card2 = (await send(board, 'POST', '/api/tasks', { title: 'C2' })).body.task.id;
    const blocked = await at('sessions', { sessionId: 'sess-1', subtaskId: waits });
    expect([blocked.status, blocked.body.reason, blocked.body.blockedBy]).toEqual([422, 'blocked', [piece]]);
    expect((await at('sessions', { sessionId: 'sess-1', subtaskId: piece }, card2)).body.reason).toBe('wrong_delivery');
    expect((await at('sessions', { sessionId: 'sess-1', subtaskId: 's-nope' })).body.reason).toBe('no_such_subtask');
  });
});

describe('fake board done rules', () => {
  const status = (id, to) => at('subtasks', { id, status: to });

  it('refuses done without a session, and accepts it with one, and again once done', async () => {
    board.addSession('sess-1');
    expect((await status(piece, 'done')).body.message).toBe('done_needs_session');
    await at('sessions', { sessionId: 'sess-1', subtaskId: piece });
    expect((await status(piece, 'done')).body).toEqual({ ok: true });
    expect((await status(piece, 'done')).body).toEqual({ ok: true });
  });

  it('moves a card to in_progress with its first piece, and to done with its last piece, and not before', async () => {
    board.addSession('sess-1');
    const second = (await at('subtasks', { title: 'Q' })).body.id;
    await status(piece, 'in_progress');
    expect(board.book.cards[0].card.status).toBe('in_progress');
    await at('sessions', { sessionId: 'sess-1', subtaskId: piece });
    await status(piece, 'done');
    expect(board.book.cards[0].card.status).toBe('in_progress');
    await at('sessions', { sessionId: 'sess-1', subtaskId: second });
    await status(second, 'done');
    expect(board.book.cards[0].card.status).toBe('done');
  });

  it('answers a scripted refusal once, and changes nothing', async () => {
    board.answerNext(/subtasks$/, 422, { ok: false, message: 'criteria_open' });
    expect((await status(piece, 'in_progress')).body.message).toBe('criteria_open');
    expect(piece0().status).toBe('todo');
    expect((await status(piece, 'in_progress')).body.ok).toBe(true);
  });
});
