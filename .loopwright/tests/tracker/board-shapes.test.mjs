import { describe, it, expect } from 'vitest';
import { createBoard, BoardRefusal, checkVersion } from '../../tracker/lib/board.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';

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
    ['a 4xx with a list', answer(400, [1])],
    ['a 5xx', answer(500, { error: 'boom' })],
    ['a failure with no cause', async () => Promise.reject(new Error('weird'))],
    ['a redirect', answer(302, '')],
    ['a 2xx that is not JSON', answer(200, '<html>hi</html>', 'text/html')],
    ['a 2xx of the wrong shape', answer(200, { hello: 'world' })],
    ['a 2xx that is null', answer(200, 'null')],
    ['a 2xx that is a list', answer(200, [1])],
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
});

describe('board answers of the wrong shape', () => {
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

describe('board answers that are looser than the fake', () => {
  it('takes a status without a label and a card that lists sessions', async () => {
    const statuses = await stubbed(answer(200, { statuses: [{ id: 'x' }] })).statuses();
    expect(statuses).toEqual([{ id: 'x', label: 'x' }]);
    const task = { task: { id: 't-1', title: 'x', status: 'todo' }, subtasks: [], sessions: [{ id: 'a' }] };
    expect((await stubbed(answer(200, { task })).card('t-1')).sessions).toEqual([{ id: 'a' }]);
    delete task.sessions;
    expect((await stubbed(answer(200, { task })).card('t-1')).sessions).toEqual([]);
  });
});

describe('board ids', () => {
  const card = { id: 't-1', title: 'x', status: 'todo' };
  const cases = [
    ['a card id with a newline', (b) => b.createCard({ title: 'x' }), { task: { ...card, id: 't-1\nrm -rf' } }],
    ['a card id that is a piece id', (b) => b.createCard({ title: 'x' }), { task: { ...card, id: 's-1' } }],
    ['a card id with no prefix', (b) => b.card('t-1'), { task: { task: { ...card, id: '1' }, subtasks: [] } }],
    ['a piece id that is a card id', (b) => b.card('t-1'), { task: { task: card, subtasks: [{ ...card, id: 't-2' }] } }],
    ['a new piece id with spaces', (b) => b.addPiece('t-1', 'x'), { ok: true, id: 's-1 2' }],
    ['a blocker id that is odd', (b) => b.card('t-1'), { task: { task: card, subtasks: [{ ...card, id: 's-1', blockedBy: ['s-1;ls'] }] } }],
  ];
  it.each(cases)('%s is the unexpected-answer error, code 3', async (_name, call, body) => {
    const error = await call(stubbed(answer(200, body))).catch((e) => e);
    expect([error.code, /shape/.test(error.message)]).toEqual([3, true]);
  });
});

describe('board writes that got no answer', () => {
  const lost = (code) => async () => Promise.reject(new TypeError('fetch failed', { cause: { code } }));
  it.each(['UND_ERR_SOCKET', 'ECONNRESET', undefined])('a write that is cut off (%s) may have gone through, and never mentions GitHub', async (code) => {
    const error = await stubbed(lost(code)).addPiece('t-1', 'x').catch((e) => e);
    expect(error.code).toBe(3);
    expect(error.message).toMatch(/may have gone through/);
    expect(error.message).toMatch(/look at the board.*same command again/is);
    expect(error.message).not.toMatch(/github/i);
    expect(error.message).toContain('http://board.test');
  });

  it('a write that times out says the same', async () => {
    const hang = (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    const error = await createBoard({ url: 'http://board.test', fetch: hang, timeoutMs: 20 }).addPiece('t-1', 'x').catch((e) => e);
    expect([error.code, /no answer/.test(error.message), /may have gone through/.test(error.message)]).toEqual([3, true, true]);
  });

  it('a write that never connected, and any read, keep the way out', async () => {
    const refused = await stubbed(lost('ECONNREFUSED')).addPiece('t-1', 'x').catch((e) => e);
    const read = await stubbed(lost('UND_ERR_SOCKET')).card('t-1').catch((e) => e);
    for (const error of [refused, read]) {
      expect(error.message).not.toMatch(/may have gone through/);
      expect(error.message).toContain('--tracker github');
    }
  });
});

describe('board request', () => {
  it('sends no credentials and no redirect following', async () => {
    const seen = [];
    const spy = async (url, init) => (seen.push(init), answer(200, { current: '2.275.0' })());
    await stubbed(spy).version();
    expect(seen[0]).toMatchObject({ method: 'GET', redirect: 'manual' });
    expect(seen[0]).not.toHaveProperty('credentials');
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
