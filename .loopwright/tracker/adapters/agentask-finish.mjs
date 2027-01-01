// finish: the board says done only after GitHub says the PR merged, and after the work is filed on the piece.
import { BoardRefusal } from '../lib/board.mjs';
import { TrackerError } from '../lib/errors.mjs';
import { defaultBranch, readPull } from '../lib/pulls.mjs';
import { MERGE_STANDS, shown } from '../lib/refusals.mjs';
import { repoName } from '../lib/repo.mjs';
import { findByIssue } from '../lib/rfc-folder.mjs';
import { carriedBy } from '../lib/trailers.mjs';
import { locate, pieceOn } from './agentask-where.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// --session beats what the environment says. A UUID is the id of a conversation, anything else is the id of a session.
function sessionToFile(flag, env) {
  const given = flag?.trim();
  if (given) return UUID.test(given) ? { conversationId: given } : { sessionId: given };
  if (env.AGENTOP_MANAGED_ID?.trim()) return { sessionId: env.AGENTOP_MANAGED_ID.trim() };
  if (env.CLAUDE_CODE_SESSION_ID?.trim()) return { conversationId: env.CLAUDE_CODE_SESSION_ID.trim() };
  return null;
}

// A conversation is filed in one place, so this runs only for a piece with no session. None to file: the board's own refusal says so.
// Answers where the board took the session from, when it did.
async function fileSession({ board }, card, piece, wanted) {
  if (!wanted) return undefined;
  try {
    return await board.file(card, { ...wanted, subtaskId: piece });
  } catch (error) {
    const live = error instanceof BoardRefusal && error.reason === 'conversation_in_fleet' && error.body.sessionId;
    if (typeof live !== 'string') throw error;
    return board.file(card, { sessionId: live, subtaskId: piece });
  }
}

// Without its landing piece the card would close with its last task, although nothing landed.
const landingGone = (card, landing) =>
  new TrackerError(`The merge stands, but ${landing ? `${landing}, the piece that this RFC lands through, is no longer on the card ${card} on the board` : 'the index of this RFC names no piece that it lands through'}, so nothing was written: finishing the last task would close the card although nothing landed. To make the piece again, run \`tracker add-task ${card} --title <title> --body-file <file>\` for a task the RFC already has, with the same title and text. Then run finish again.`, 1);

const movedLine = (from) => `The session was moved here from ${shown(from.taskId)}${from.subtaskId ? ` (${shown(from.subtaskId)})` : ''}.`;

// Everything that GitHub and this checkout say, so that applying it later needs neither: the PR, its base and the session of this moment.
export async function resolveFinish({ ctx }, ref, { pr, session }) {
  const pull = await readPull(ctx, pr);
  if (!pull.merged) throw new TrackerError(`PR #${pr} is not merged (${pull.url}). Merge it first, then run finish again. Nothing was written to the board.`, 1);
  const { card, piece, landing, landingRef } = locate(ctx, ref, { landing: true });
  const branch = landing ? await defaultBranch(ctx) : pull.base;
  if (branch !== pull.base) throw new TrackerError(`PR #${pr} was merged into ${pull.base}, but an RFC lands only when its PR reaches ${branch}. Nothing was written to the board.`, 1);
  const carried = carriedBy(pull.body, (n) => findByIssue(ctx.root, n, repoName(ctx))?.ref);
  const own = landing ? [card, landingRef] : [piece];
  // A wrong PR number would close the wrong task.
  if (carried.length && !carried.some((found) => own.includes(found))) {
    throw new TrackerError(`PR #${pr} carries the trailer for ${carried.map(shown).join(', ')}, and none of them is ${landing ? `${card} or ${landingRef}` : piece}. Finishing it would close the wrong task, so nothing was written to the board. Check --pr: it may be the number of another PR. If it is the right one, add the line \`Loopwright-Task: agentask:${landing ? card : piece}\` to the body of the PR.`, 1);
  }
  return { card, piece, landing: landingRef ?? null, args: { pr, base: pull.base, session: sessionToFile(session, ctx.env) } };
}

export async function finish(env, { card, piece, landing, args: { pr, base, session } }) {
  const { board, url } = env;
  const read = await board.card(card);
  if (!read.pieces.some((found) => found.id === landing)) throw landingGone(card, landing);
  const { status } = pieceOn(read, piece);
  if (status === 'done') return `${piece} is already done, nothing to do`;
  if (status === 'abandoned') throw new TrackerError(`${piece} is abandoned: a person abandoned it on the board, so it is not closed from here. Reopen it there first, then run finish again. ${MERGE_STANDS}`, 1);
  const moved = read.sessions.some((filed) => filed.subtaskId === piece) ? undefined : await fileSession(env, card, piece, session);
  await board.editPiece(card, piece, { status: 'done' });
  return [`${piece}: done, PR #${pr} merged into ${base}`, `${url}/tasks/${card}`, ...(moved ? [movedLine(moved)] : [])].join('\n');
}
