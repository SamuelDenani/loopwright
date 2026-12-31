// What the routes of the fake board have in common. Written from the observed behaviour of the real board.
export const refuse = (status, body) => [status, { ok: false, ...body }];
export const ok = (extra = {}) => [200, { ok: true, ...extra }];

export const nextId = (book, prefix) => `${prefix}-${(++book.seq).toString(16).padStart(6, '0')}`;

const lower = (text) => text.toLowerCase();
export const find = (book, ref) =>
  book.cards.find((e) => e.card.id === ref) ??
  book.cards.find((e) => e.card.title === ref) ??
  book.cards.find((e) => lower(e.card.title) === lower(ref));

const UNSTARTED = ['backlog', 'todo'];
export const unstarted = (status) => UNSTARTED.includes(status);

/** The names that speak for the owner or the engine: a request may not use them as holder or author. */
export const reservedName = (name) => ['owner', 'you', 'dono'].includes(lower(name).trim()) || lower(name).trim().startsWith('flow:');
export const reservedRefusal = (name) =>
  refuse(lower(name).trim().startsWith('flow:') ? 400 : 403, { error: 'reserved_actor', sentence: `"${name}" is not a name to claim or to write as` });

/** Work begun on a piece, or filed on it, starts the card too when it was not started. */
export function startCard(entry) {
  if (unstarted(entry.card.status)) entry.card.status = 'in_progress';
}

/** Whether work is filed on this piece, a live session or a historical conversation alike. */
export const hasFiling = (book, entry, pieceId) => book.filings.some((f) => f.taskId === entry.card.id && f.subtaskId === pieceId);
