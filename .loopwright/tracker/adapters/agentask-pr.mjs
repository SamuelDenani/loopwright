// What the board shows about the PR of a piece, and why it is stuck. Every call can be run again: it only writes what is missing.
import { TrackerError } from '../lib/errors.mjs';
import { shown } from '../lib/refusals.mjs';
import { AUTHOR } from './agentask-write.mjs';
import { OPEN, locate, pieceOn } from './agentask-where.mjs';

// Ready is in review, open is work in progress. A status that a person added, and a piece that is closed, stay as they are.
function statusFor(state, status) {
  if (!OPEN.includes(status)) return status;
  if (state === 'ready') return 'in_review';
  return status === 'in_review' ? 'in_progress' : status;
}

// What is known without the board: where the PR of this task belongs. The landing piece is the RFC's own, so a replay needs no folder.
const placed = (ctx, ref, args) => {
  const { card, piece, landingRef } = locate(ctx, ref, { landing: true });
  return { card, piece, landing: landingRef ?? null, args };
};
export const resolvePr = async ({ ctx }, ref, { url, state }) => placed(ctx, ref, { url, state });
export const resolveBlock = async ({ ctx }, ref, { reason }) => placed(ctx, ref, { reason });

export async function pr({ board, url }, { card, piece, args: { url: address, state } }) {
  const read = await board.card(card);
  const { status } = pieceOn(read, piece);
  // The board appends a link every time, so the address is looked for first.
  const linked = (Array.isArray(read.card.links) ? read.card.links : []).some((link) => link.url === address);
  if (!linked) await board.addLink(card, { url: address, label: `PR for ${piece}`, kind: 'pr' });
  const next = statusFor(state, status);
  if (next !== status) await board.editPiece(card, piece, { status: next });
  return `${piece}: ${linked ? 'PR was linked already' : 'PR linked'}, ${shown(next)}\n${url}/tasks/${card}`;
}

export async function block({ board, url }, { card, piece, args: { reason } }) {
  const read = await board.card(card);
  const { status } = pieceOn(read, piece);
  if (!OPEN.includes(status)) throw new TrackerError(`${piece} is ${shown(status)} on the board, so it is not blocked. Reopen it on the board first if it is not finished.`, 1);
  const body = `Blocked: ${reason}`;
  const last = read.comments.filter((comment) => comment.subtaskId === piece).at(-1);
  // The comment goes first and the status after it, so a run that died between them is finished by the next one without a second comment.
  const said = last?.author === AUTHOR && last.body === body;
  if (!said) await board.comment(card, { author: AUTHOR, body, subtaskId: piece });
  if (status !== 'blocked') await board.editPiece(card, piece, { status: 'blocked' });
  return `${piece}: blocked\n${url}/tasks/${card}`;
}
