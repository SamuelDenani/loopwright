// Which card and piece a reference means, and what the board says about them.
import { TrackerError } from '../lib/errors.mjs';
import { findByCard, findByPiece, missing } from '../lib/rfc-folder.mjs';

// The statuses that a piece can be worked on from. A status that a person added to the board is not one of them.
export const OPEN = ['backlog', 'todo', 'in_progress', 'blocked', 'in_review'];

/**
 * `{ card, piece, landing, landingRef }`: `landingRef` is the landing piece the RFC folder names, whichever ref was given. A card is the card itself, or with `landing` its landing piece: what `pr`, `block` and `finish` act on.
 * A piece is looked up in the RFC folder of this checkout, since the board cannot find a piece by its id.
 */
export function locate(ctx, ref, { landing = false } = {}) {
  if (ref.startsWith('t-')) {
    const landingRef = findByCard(ctx.root, ref)?.index.landing;
    if (landing && !landingRef) throw new TrackerError(`${ref} has no landing piece in this checkout. Run \`tracker add-task\` for it first, or check out the branch that carries the RFC.`, 1);
    return { card: ref, piece: landing ? landingRef : null, landing, landingRef };
  }
  const hit = findByPiece(ctx.root, ref);
  if (!hit) throw missing(ref);
  return { card: hit.index.card, piece: ref, landing: hit.task === null, landingRef: hit.index.landing };
}

export function pieceOn({ card, pieces }, ref) {
  const found = pieces.find((piece) => piece.id === ref);
  if (!found) throw new TrackerError(`${ref} is no longer on the card ${card.id} on the board. Check the board, or the branch that carries the RFC.`, 1);
  return found;
}
