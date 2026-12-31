// The routes of the fake board, one small function each. Written from the observed behaviour of the real board.
const refuse = (status, body) => [status, { ok: false, ...body }];
const ok = (extra = {}) => [200, { ok: true, ...extra }];

const STATUS_IDS = ['backlog', 'todo', 'in_progress', 'blocked', 'in_review', 'done', 'abandoned'];
const KEPT = new Set(['todo', 'in_progress', 'blocked', 'done']);

export function newBook(version, now = Date.now) {
  const statuses = STATUS_IDS.map((id, order) => ({ id, label: id, color: '#888', protected: KEPT.has(id), order }));
  return { version, statuses, cards: [], seq: 0, now };
}

const nextId = (book, prefix) => `${prefix}-${(++book.seq).toString(16).padStart(6, '0')}`;

// createdAt is an ISO string, as the real board writes it.
export function addCard(book, { title, detail = '', createdAt = new Date(book.now()).toISOString() }) {
  const card = { id: nextId(book, 't'), title, detail, status: 'todo', labels: [], createdAt };
  const entry = { card, pieces: [], comments: [] };
  book.cards.push(entry);
  return entry;
}

export function addPieceTo(book, entry, title) {
  const piece = { id: nextId(book, 's'), title, status: 'todo', notes: '', blockedBy: [] };
  entry.pieces.push(piece);
  return piece;
}

const lower = (text) => text.toLowerCase();
const find = (book, ref) =>
  book.cards.find((e) => e.card.id === ref) ??
  book.cards.find((e) => e.card.title === ref) ??
  book.cards.find((e) => lower(e.card.title) === lower(ref));

function readCard({ book, ref }) {
  const entry = find(book, ref);
  if (!entry) return [404, { error: 'no_such_task' }];
  const task = { task: entry.card, subtasks: entry.pieces, sessions: [], comments: entry.comments, subtaskRollups: {} };
  return [200, { excludedByFilter: false, task }];
}

function createCard({ book, body }) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) return [400, { error: 'title_required' }];
  const old = book.cards.find((e) => e.card.title === title);
  const entry = old ?? addCard(book, { title, detail: typeof body.detail === 'string' ? body.detail.trim() : '' });
  return [200, { task: entry.card }];
}

function editCard({ book, ref, body }) {
  const entry = find(book, ref);
  if (!entry) return refuse(404, {});
  if (typeof body.detail === 'string') entry.card.detail = body.detail.trim();
  if (Array.isArray(body.labels)) entry.card.labels = body.labels;
  return ok();
}

function editPiece(book, entry, body) {
  const piece = entry.pieces.find((p) => p.id === body.id);
  if (!piece) {
    const elsewhere = book.cards.some((e) => e.pieces.some((p) => p.id === body.id));
    return elsewhere ? refuse(422, { reason: 'subtask_not_in_task', message: 'not on this card' }) : refuse(404, { message: 'no_such_subtask' });
  }
  if (body.status !== undefined) {
    if (!book.statuses.some((s) => s.id === body.status)) return refuse(400, { message: 'unknown_status' });
    // The sessions routes belong to a later task, so no piece has a session yet: `done` is always refused.
    if (body.status === 'done') return refuse(422, { message: 'done_needs_session' });
    piece.status = body.status;
  }
  if (typeof body.notes === 'string') piece.notes = body.notes;
  if (Array.isArray(body.blockedBy)) {
    const siblings = new Set(entry.pieces.map((p) => p.id));
    piece.blockedBy = [...new Set(body.blockedBy)].filter((id) => id !== piece.id && siblings.has(id));
  }
  return ok();
}

function subtasks({ book, ref, body }) {
  const entry = find(book, ref);
  if (body.id !== undefined) return entry ? editPiece(book, entry, body) : refuse(404, { reason: 'no_such_task' });
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!entry || !title) return refuse(400, { id: null });
  return ok({ id: addPieceTo(book, entry, title).id });
}

// An id in the body means an edit of that comment, wherever it is: the board does not scope it to the card.
function editComment(book, { id, body }) {
  const found = book.cards.flatMap((e) => e.comments).find((c) => c.id === id);
  const text = String(body ?? '').trim();
  if (!found || !text) return refuse(400, {});
  found.body = text;
  return ok();
}

function comments({ book, ref, body }) {
  const entry = find(book, ref);
  if (!entry) return refuse(404, { reason: 'no_such_task' });
  if (typeof body.id === 'string') return editComment(book, body);
  if (typeof body.body !== 'string' || !body.body.trim()) return refuse(400, { reason: 'empty' });
  const { subtaskId } = body;
  if (subtaskId && !entry.pieces.some((p) => p.id === subtaskId)) return refuse(422, { reason: 'no_such_subtask', message: 'no such piece here' });
  const id = nextId(book, 'c');
  const at = new Date(book.now()).toISOString();
  entry.comments.push({ id, taskId: entry.card.id, ...(subtaskId ? { subtaskId } : {}), author: body.author, body: body.body, createdAt: at });
  return ok({ id });
}

const ROUTES = [
  ['GET', /^\/api\/version$/, ({ book }) => [200, { current: book.version, latest: book.version, hasUpdate: false }]],
  ['GET', /^\/api\/tasks\/statuses$/, ({ book }) => [200, { statuses: book.statuses }]],
  ['GET', /^\/api\/tasks\/([^/]+)$/, readCard],
  ['POST', /^\/api\/tasks$/, createCard],
  ['POST', /^\/api\/tasks\/([^/]+)$/, editCard],
  ['POST', /^\/api\/tasks\/([^/]+)\/subtasks$/, subtasks],
  ['POST', /^\/api\/tasks\/([^/]+)\/comments$/, comments],
];

/** Runs one request against the book and returns `[status, body]`. */
export function route(book, method, path, body) {
  for (const [verb, pattern, handler] of ROUTES) {
    const match = verb === method && pattern.exec(path);
    if (match) return handler({ book, ref: match[1] && decodeURIComponent(match[1]), body });
  }
  return [404, { error: 'not_found' }];
}
