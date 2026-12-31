// What a refusal of the board means, in one line that says what a person can do. A code that is not here is printed as it came.
import { BoardRefusal } from './board.mjs';
import { TrackerError } from './errors.mjs';

const MEANING = {
  done_needs_session: 'The board does not close a task that has no session filed on it. Pass --session <id> of the session that did the work, then run finish again.',
  criteria_open: 'The task has acceptance criteria that are still open on the board. Verify or close them there, then run this again.',
  criteria_unverified: 'The task has criteria that nobody has verified yet on the board. Get them verified there, then run this again.',
  unknown_status: 'The board does not know a status that Loopwright uses. Run `tracker check`, and add the status on the board (Settings).',
  wrong_delivery: 'That task belongs to another card on the board. Check the reference and the RFC folder of this checkout.',
  no_such_conversation: 'The board does not know this conversation, so it cannot be filed. Pass --session with the id of a session that is on the board.',
  conversation_in_fleet: 'The board has this conversation as a live session and wants it filed by its session id. Pass --session <session id>.',
  no_such_session: 'The board does not know this session id. Check --session, or AGENTOP_MANAGED_ID.',
  no_such_subtask: 'The board has no such task on that card. Check the board and the RFC folder of this checkout.',
};
const MERGE_STANDS = 'The merge stands: the PR stays merged, only the board was not updated, and nothing was forced.';

/** Text the board sent, cut and made printable before it reaches a terminal. */
export const shown = (text) => String(text).slice(0, 120).replace(/[^ -~]/g, '?');

const meaning = ({ reason, body }) => {
  const { code, message } = body.guard ?? {};
  if (code) return `The board's guard ${shown(code)} refused this${message ? `: ${shown(message)}` : ''}. Settle that on the board, then run this again.`;
  if (reason !== 'blocked') return MEANING[reason];
  return `The task is still waiting for tasks that are not done${Array.isArray(body.blockedBy) ? ` (${body.blockedBy.map(shown).join(', ')})` : ''}. Finish those first.`;
};

/** A refusal of the board turned into its meaning, exit 1. Anything else, and a card the board does not have, goes through. */
export function explain(error, { merged = false } = {}) {
  if (!(error instanceof BoardRefusal) || error.reason === 'no_such_task') return error;
  return new TrackerError(`${meaning(error) ?? error.message}${merged ? ` ${MERGE_STANDS}` : ''}`, 1);
}
