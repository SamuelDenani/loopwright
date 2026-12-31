import { createServer } from 'node:http';
import { addCard, addPieceTo, newBook, route } from './fake-board-routes.mjs';

// A key that is never sent, and the route it is never sent to (any route when there is none).
const NEVER_SENT = [['takeover'], ['force'], ['allowOpenSubtasks'], ['detach', '/sessions'], ['remove', '/links']];
const CARD_PATH = /^\/api\/tasks(\/[^/]+)?$/;

function violationsOf(method, path, body) {
  const found = [];
  if (method === 'DELETE') found.push(`DELETE ${path}`);
  if (body.remove === true) found.push(`remove: true in ${path}`);
  for (const [key, tail] of NEVER_SENT) if (key in body && (!tail || path.endsWith(tail))) found.push(`${key} in ${path}`);
  if ('repo' in body && CARD_PATH.test(path)) found.push(`a write of a card's repo in ${path}`);
  return found;
}

const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });

function parseJson(req, raw) {
  if (req.method === 'GET' || req.method === 'DELETE') return {};
  try {
    const parsed = JSON.parse(raw);
    const json = String(req.headers['content-type']).includes('application/json');
    return json && parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const reply = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

async function handle(board, req, res) {
  const body = parseJson(req, await readBody(req));
  const path = new URL(req.url, 'http://fake').pathname;
  board.requests.push({ method: req.method, path, body });
  board.violations.push(...violationsOf(req.method, path, body ?? {}));
  if (board.mode === 'silent') return;
  if (board.mode === 'html') return reply(res, 200, '<!doctype html><title>other server</title>', 'text/html');
  if (board.mode === 'redirect') return res.writeHead(302, { location: '/elsewhere' }).end();
  if (req.method === 'DELETE') return reply(res, 405, { error: 'method_not_allowed' });
  if (body === null) return reply(res, 415, { error: 'json_required', sentence: 'Send JSON.' });
  const scripted = board.scripts.findIndex((script) => script.pattern.test(path) && req.method === 'POST');
  const [status, answer] = scripted >= 0 ? board.scripts.splice(scripted, 1)[0].answer : route(board.book, req.method, path, body);
  if (board.dropOnce && req.method === 'POST') {
    board.dropOnce = false;
    return req.socket.destroy();
  }
  reply(res, status, answer);
}

/** Starts a fake Agentistics board on a free local port. Fail the test that uses it by closing it: `close()` rejects on a violation. */
export async function startBoard({ version = '2.275.0', mode = 'json', now } = {}) {
  const board = { book: newBook(version, now), mode, requests: [], violations: [], scripts: [], dropOnce: false, port: 0 };
  const server = createServer((req, res) => handle(board, req, res));
  const stop = () => new Promise((resolve) => (server.closeAllConnections(), server.close(() => resolve())));
  const restart = () =>
    new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(board.port, '127.0.0.1', () => {
        server.off('error', reject);
        board.port = server.address().port;
        board.url = `http://127.0.0.1:${board.port}`;
        resolve();
      });
    });
  const close = async () => {
    await stop();
    if (board.violations.length) throw new Error(`The fake board saw forbidden requests: ${board.violations.join('; ')}`);
  };
  Object.assign(board, {
    stop,
    restart,
    close,
    dropNext: () => (board.dropOnce = true),
    // The next POST to a path that matches gets this answer and changes nothing: for a refusal that the fake does not model.
    answerNext: (pattern, status, body) => board.scripts.push({ pattern, answer: [status, body] }),
    addSession: (id, conversationId) => board.book.registry.push({ id, conversationId }),
    addConversation: (id) => board.book.history.push(id),
    addCard: (fields) => addCard(board.book, fields),
    addPiece: (entry, title) => addPieceTo(board.book, entry, title),
  });
  await restart();
  return board;
}

/** One request to the fake, answered as `{ status, body }`. */
export async function send(board, method, path, body) {
  const init = { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) };
  const res = await fetch(`${board.url}${path}`, init);
  return { status: res.status, body: await res.json() };
}
