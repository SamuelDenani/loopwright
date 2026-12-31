// Filing a session or a conversation on a card or a piece. One conversation is filed in one place, so filing it again moves it.
import { find, ok, refuse, startCard, unstarted } from './fake-board-shared.mjs';

// Where the filing goes. The checks run in the order of the real board; a piece of another card is refused last.
function target(book, entry, subtaskId) {
  if (!subtaskId) return { entry };
  const owner = book.cards.find((e) => e.pieces.some((p) => p.id === subtaskId));
  const piece = owner?.pieces.find((p) => p.id === subtaskId);
  if (!piece) return { refusal: refuse(404, { reason: 'no_such_subtask' }) };
  const open = piece.blockedBy.filter((id) => owner.pieces.some((p) => p.id === id && p.status !== 'done'));
  if (open.length) return { refusal: refuse(422, { reason: 'blocked', blockedBy: open }) };
  if (owner !== entry) return { refusal: refuse(404, { reason: 'wrong_delivery' }) };
  return { entry, piece };
}

// The row that stands for a conversation that no live session has: a historical one.
function whoIs(book, { sessionId, conversationId }) {
  if (sessionId !== undefined) {
    const row = book.registry.find((r) => r.id === sessionId);
    return row ? { id: row.id, conversationId: row.conversationId } : { refusal: refuse(404, { reason: 'no_such_session' }) };
  }
  const live = book.registry.find((r) => r.conversationId === conversationId);
  if (live) return { refusal: refuse(422, { reason: 'conversation_in_fleet', sessionId: live.id }) };
  if (!book.history.includes(conversationId)) return { refusal: refuse(422, { reason: 'no_such_conversation' }) };
  return { id: `hist:${conversationId}`, conversationId };
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

// Filing again is a move: the old filing goes, and the answer says from where.
function file(book, entry, who, piece) {
  const filing = { id: who.id, conversationId: who.conversationId, taskId: entry.card.id, subtaskId: piece?.id ?? null };
  const before = book.filings.find((f) => f.id === who.id);
  book.filings = [...book.filings.filter((f) => f !== before), filing];
  if (piece && unstarted(piece.status)) piece.status = 'in_progress';
  startCard(entry);
  const moved = before && (before.taskId !== filing.taskId || before.subtaskId !== filing.subtaskId);
  return ok(moved ? { movedFrom: { taskId: before.taskId, subtaskId: before.subtaskId } } : {});
}

export function sessions({ book, ref, body }) {
  const entry = find(book, ref);
  if (!entry) return refuse(404, { reason: 'no_such_task' });
  const conversationId = text(body.conversationId);
  if (conversationId && body.sessionId) return refuse(400, { reason: 'session_or_conversation' });
  const who = whoIs(book, conversationId ? { conversationId } : { sessionId: text(body.sessionId) });
  const where = who.refusal ? who : target(book, entry, text(body.subtaskId) || undefined);
  return where.refusal ?? file(book, entry, who, where.piece);
}
