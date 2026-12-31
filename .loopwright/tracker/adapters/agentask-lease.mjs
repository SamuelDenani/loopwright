// The lease of a card: start, renew and release. The lease is the clone's, never a session's, and is never taken over.
import { BoardRefusal } from '../lib/board.mjs';
import { TrackerError } from '../lib/errors.mjs';
import { holderName } from '../lib/holder.mjs';
import { shown } from '../lib/refusals.mjs';
import { OPEN, locate, pieceOn } from './agentask-where.mjs';

const LEASE_MS = 30 * 60 * 1000;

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

export async function start(env, ref) {
  const { card, piece } = locate(env.ctx, ref);
  const read = await env.board.card(card);
  const status = piece ? pieceOn(read, piece).status : read.card.status;
  if (!OPEN.includes(status)) throw new TrackerError(`${ref} is ${shown(status)} on the board, so it is not started. A task that is done or abandoned stays closed: reopen it on the board if there is more to do.`, 1);
  const until = await take(env, card);
  if (piece && status !== 'in_progress') await env.board.editPiece(card, piece, { status: 'in_progress' });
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
