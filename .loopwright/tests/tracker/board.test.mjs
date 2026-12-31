import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { startBoard } from '../support/fake-board.mjs';
import { createBoard, BoardRefusal, checkVersion } from '../../tracker/lib/board.mjs';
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
    expect([read.pieces, read.sessions]).toEqual([[], []]);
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

const answer = (status, body, type = 'application/json') => async () =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });
const stubbed = (fetchStub) => createBoard({ url: 'http://board.test', fetch: fetchStub });

describe('board refusal shapes', () => {
  const shapes = [
    [{ guard: { code: 'g1', message: 'm' }, reason: 'r', error: 'e', message: 'x' }, 'g1'],
    [{ ok: false, reason: 'r', error: 'e', message: 'x' }, 'r'],
    [{ error: 'e', message: 'x' }, 'e'],
    [{ message: 'x' }, 'x'],
    [{ guard: {} }, 'refused'],
  ];
  it.each(shapes)('%j has the reason %s', async (body, reason) => {
    const error = await stubbed(answer(422, body)).card('t-1').catch((e) => e);
    expect([error.code, error.reason]).toEqual([1, reason]);
  });
});

describe('board that cannot be asked', () => {
  const broken = [
    ['a 4xx with no reason', answer(400, {})],
    ['a 4xx that is not JSON', answer(404, '<html>no</html>', 'text/html')],
    ['a 5xx', answer(500, { error: 'boom' })],
    ['a redirect', answer(302, '')],
    ['a 2xx that is not JSON', answer(200, '<html>hi</html>', 'text/html')],
    ['a 2xx of the wrong shape', answer(200, { hello: 'world' })],
    ['a connection refused', async () => Promise.reject(new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }))],
    ['a connection that fails', async () => Promise.reject(new TypeError('fetch failed', { cause: { code: 'UND_ERR_SOCKET' } }))],
  ];
  it.each(broken)('%s is code 3 with the way out', async (_name, fetchStub) => {
    const error = await stubbed(fetchStub).card('t-1').catch((e) => e);
    expect(error).toBeInstanceOf(TrackerError);
    expect(error).not.toBeInstanceOf(BoardRefusal);
    expect(error.code).toBe(3);
    expect(error.message).toContain('http://board.test');
    expect(error.message).toContain('tracker.agentask.url');
    expect(error.message).toContain('--tracker github');
  });

  const wrongShapes = [
    ['a card without a status', { task: { task: { id: 't-1', title: 'x' }, subtasks: [] } }],
    ['pieces that are not a list', { task: { task: { id: 't-1', title: 'x', status: 'todo' }, subtasks: {} } }],
    ['a piece with blockers that are not strings', { task: { task: { id: 't-1', title: 'x', status: 'todo' }, subtasks: [{ id: 's-1', title: 'a', status: 'todo', blockedBy: [1] }] } }],
    ['sessions that are not a list', { task: { task: { id: 't-1', title: 'x', status: 'todo' }, subtasks: [], sessions: 'no' } }],
  ];
  it.each(wrongShapes)('reading %s is code 3', async (_name, body) => {
    const error = await stubbed(answer(200, body)).card('t-1').catch((e) => e);
    expect(error.code).toBe(3);
  });

  it.each([
    ['version', (b) => b.version(), { current: 5 }],
    ['statuses', (b) => b.statuses(), { statuses: [{ label: 'x' }] }],
    ['createCard', (b) => b.createCard({ title: 'x' }), { task: { id: 't-1' } }],
    ['editCard', (b) => b.editCard('t-1', {}), { ok: 'yes' }],
    ['addPiece', (b) => b.addPiece('t-1', 'x'), { ok: true }],
    ['editPiece', (b) => b.editPiece('t-1', 's-1', {}), {}],
    ['comment', (b) => b.comment('t-1', { author: 'a', body: 'b' }), { ok: false, id: 1 }],
  ])('%s of the wrong shape is code 3', async (_name, call, body) => {
    const error = await call(stubbed(answer(200, body))).catch((e) => e);
    expect(error.code).toBe(3);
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

  it('sends no credentials and no redirect following', async () => {
    const seen = [];
    const spy = async (url, init) => (seen.push(init), answer(200, { current: '2.275.0' })());
    await stubbed(spy).version();
    expect(seen[0]).toMatchObject({ method: 'GET', redirect: 'manual', credentials: 'omit' });
    expect(seen[0].headers.authorization).toBeUndefined();
    expect(seen[0].signal).toBeInstanceOf(AbortSignal);
  });
});

describe('checkVersion', () => {
  it.each(['2.273.0', '2.275.0', '2.999.12', '2.273.1-beta.1'])('accepts %s', (version) => {
    expect(() => checkVersion(version)).not.toThrow();
  });

  it.each([
    ['2.272.9', /older/],
    ['1.0.0', /older/],
    ['3.0.0', /newer/],
    ['4.1.0', /newer/],
    ['v2.3', /read/],
    ['', /read/],
    [undefined, /read/],
    ['<script>', /read/],
  ])('refuses %s with code 2 and its own words', (version, words) => {
    const error = (() => { try { checkVersion(version); } catch (e) { return e; } })();
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(2);
    expect(error.message).toMatch(words);
    expect(error.message).toContain('2.273.0');
    expect(error.message).toContain('3.0.0');
  });
});
