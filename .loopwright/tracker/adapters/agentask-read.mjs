// Reading the board: the part of the board adapter that never writes. State comes from the board, labels from index.json.
import { TrackerError } from '../lib/errors.mjs';
import { findByCard, findByPiece, missing } from '../lib/rfc-folder.mjs';

const AS_IS = ['in_progress', 'in_review', 'blocked', 'done', 'abandoned'];

// `other` is a status a person added to the board: neither startable nor finished, shown with its own name.
function stateReader(board) {
  let labels;
  return async (status) => {
    if (['backlog', 'todo'].includes(status)) return { state: 'open' };
    if (AS_IS.includes(status)) return { state: status };
    labels ??= board.statuses();
    return { state: 'other', status: (await labels).find((s) => s.id === status)?.label ?? status };
  };
}

async function entry(piece, { pieces, stateOf, folder }) {
  const blockedBy = [];
  for (const id of piece.blockedBy ?? []) {
    const blocker = pieces.find((p) => p.id === id);
    if (blocker) blockedBy.push({ ref: id, state: (await stateOf(blocker.status)).state });
  }
  const landing = folder?.index.landing === piece.id;
  return { ref: piece.id, title: piece.title, ...(await stateOf(piece.status)), blockedBy, ...(landing ? { landing: true } : {}) };
}

export async function showCard(board, ctx, url, ref) {
  const { card, pieces } = await board.card(ref);
  const folder = findByCard(ctx.root, card.id);
  const stateOf = stateReader(board);
  const tasks = [];
  for (const piece of pieces) tasks.push(await entry(piece, { pieces, stateOf, folder }));
  const labels = Array.isArray(card.labels) ? card.labels : [];
  return {
    ref: card.id, tracker: 'agentask', kind: labels.includes('rfc') ? 'rfc' : null, title: card.title, ...(await stateOf(card.status)),
    url: `${url}/tasks/${card.id}`, labels, parent: null, blockedBy: [], tasks,
  };
}

export async function showPiece(board, ctx, url, ref) {
  const hit = findByPiece(ctx.root, ref);
  if (!hit) throw missing(ref);
  const { card, pieces } = await board.card(hit.index.card);
  const piece = pieces.find((p) => p.id === ref);
  if (!piece) throw new TrackerError(`${ref} is no longer on the card ${card.id} on the board. Check the board, or the branch that carries the RFC.`, 1);
  const found = await entry(piece, { pieces, stateOf: stateReader(board), folder: hit });
  return {
    ref, tracker: 'agentask', kind: 'task', ...found, url: `${url}/tasks/${card.id}`, labels: hit.task?.labels ?? [],
    parent: { ref: card.id, title: card.title }, tasks: [],
  };
}
