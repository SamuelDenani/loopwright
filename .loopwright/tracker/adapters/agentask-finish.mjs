// finish: the board says done only after GitHub says the PR merged, and after the work is filed on the piece.
import { BoardRefusal } from '../lib/board.mjs';
import { TrackerError } from '../lib/errors.mjs';
import { defaultBranch, readPull } from '../lib/pulls.mjs';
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
async function fileSession({ ctx, board }, card, piece, flag) {
  const wanted = sessionToFile(flag, ctx.env);
  if (!wanted) return;
  try {
    await board.file(card, { ...wanted, subtaskId: piece });
  } catch (error) {
    const live = error instanceof BoardRefusal && error.reason === 'conversation_in_fleet' && error.body.sessionId;
    if (typeof live !== 'string') throw error;
    await board.file(card, { sessionId: live, subtaskId: piece });
  }
}

export async function finish(env, ref, { pr, session }) {
  const { ctx, board, url } = env;
  const pull = await readPull(ctx, pr);
  if (!pull.merged) throw new TrackerError(`PR #${pr} is not merged (${pull.url}). Merge it first, then run finish again. Nothing was written to the board.`, 1);
  const { card, piece, landing } = locate(ctx, ref, { landing: true });
  const branch = landing ? await defaultBranch(ctx) : pull.base;
  if (branch !== pull.base) throw new TrackerError(`PR #${pr} was merged into ${pull.base}, but an RFC lands only when its PR reaches ${branch}. Nothing was written to the board.`, 1);
  const read = await board.card(card);
  if (pieceOn(read, piece).status === 'done') return `${piece} is already done, nothing to do`;
  if (!read.sessions.some((filed) => filed.subtaskId === piece)) await fileSession(env, card, piece, session);
  await board.editPiece(card, piece, { status: 'done' });
  return `${piece}: done, PR #${pr} merged into ${pull.base}\n${url}/tasks/${card}`;
}
