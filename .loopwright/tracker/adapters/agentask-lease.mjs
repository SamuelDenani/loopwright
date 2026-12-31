// The lease of a card: start, renew and release. The lease is the clone's, never a session's, and is never taken over.
import { BoardRefusal } from '../lib/board.mjs';
import { TrackerError } from '../lib/errors.mjs';
import { holderName } from '../lib/holder.mjs';
import { shown } from '../lib/refusals.mjs';
import { OPEN, locate, pieceOn } from './agentask-where.mjs';

export const LEASE_MS = 30 * 60 * 1000;

const heldBy = (error, whose) => {
  if (!(error instanceof BoardRefusal) || !['held', 'other'].includes(error.reason)) return error;
  const [who, until] = [shown(error.body.heldBy), error.body.until && ` until ${shown(error.body.until)}`];
  return new TrackerError(whose(`${who}${until ?? ''}`), 1);
};

// The claim is the first and only write of a start or a renew: when somebody else holds the lease, nothing else was tried.
async function take({ ctx, board }, card, lost) {
  try {
    return await board.claim(card, holderName(ctx), LEASE_MS);
  } catch (error) {
    throw heldBy(error, (who) => (lost ? `The lease on ${card} is now held by ${who}. Finish the current step and start no other task: this lease is not yours any more. Nothing was written.` : `${card} is leased by ${who}. Nothing was written. Wait for the lease to run out, or ask whoever holds it to release it. It is never taken over.`));
  }
}

// Why this is not started, or null. A card that is closed closes the pieces under it.
function notStartable(read, ref, piece) {
  const own = piece ? pieceOn(read, piece).status : read.card.status;
  if (!OPEN.includes(read.card.status)) return `${ref}${piece ? ` is on ${read.card.id}, which` : ''} is ${shown(read.card.status)} on the board`;
  return OPEN.includes(own) ? null : `${ref} is ${shown(own)} on the board`;
}

export async function start(env, ref) {
  const { card, piece } = locate(env.ctx, ref);
  const read = await env.board.card(card);
  const why = notStartable(read, ref, piece);
  if (why) throw new TrackerError(`${why}, so it is not started. Something done or abandoned stays closed: reopen it on the board if there is more to do.`, 1);
  const until = await take(env, card);
  if (piece && pieceOn(read, piece).status !== 'in_progress') await env.board.editPiece(card, piece, { status: 'in_progress' });
  return `${ref}: leased until ${until}\n${env.url}/tasks/${card}`;
}

export async function renew(env, ref) {
  const { card } = locate(env.ctx, ref);
  const until = await take(env, card, true);
  return `${card}: lease renewed until ${until}\n${env.url}/tasks/${card}`;
}

export async function release({ ctx, board, url }, ref) {
  const { card } = locate(ctx, ref);
  try {
    await board.release(card, holderName(ctx));
  } catch (error) {
    throw heldBy(error, (who) => `${card} is leased by ${who}, not by this clone, so the lease was left as it is. It is never released for somebody else.`);
  }
  return `${card}: lease released\n${url}/tasks/${card}`;
}
