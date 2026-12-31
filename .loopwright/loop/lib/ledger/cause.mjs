/** The cause that a fix is made under, and the rule that a second fix of one finding needs another: pure, `(state, event) -> problems`. */
import { problem } from './checks.mjs';
import { dispatchOf, isOpen, notDone, outcomeOf, twinOf } from './keys.mjs';

const says = (what) => problem('dispatch', what);
const squash = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();
// Two causes are the same when the place is, or the words are.
const sameCause = (a, b) => squash(a.at) === squash(b.at) || squash(a.what) === squash(b.what);
const show = ({ at, what }) => `"${at}: ${what}"`;

/** `{ named }` of the investigation that the event names, or `{ why }` when it cannot be the cause of this fix. */
function investigationOf(state, event) {
  const id = event.investigation;
  const named = dispatchOf(state, id);
  if (named === undefined) return { why: `investigation names ${id}, and there is no such dispatch` };
  if (named.task !== event.task) return { why: `investigation names ${id}, which is a dispatch of task #${named.task}, and this fix is of task #${event.task}` };
  if (named.role !== 'investigator') return { why: `investigation names ${id}, which is a ${named.role}, and investigation names an investigator` };
  const why = notDone(named);
  return why === null ? { named } : { why: `investigation names ${id}, which has not come back done (${why})` };
}

/** The cause of a dispatch: the one its brief gave, or the one of the investigation that it names. Undefined for none. */
export const causeOf = (state, event) => event.cause ?? (event.investigation === undefined ? undefined : investigationOf(state, event).named?.returned.answer.cause);

/** The fixes of the same task and finding that count: done, or out and not replaced, and not the one that this dispatch replaces. */
function earlierFixes(state, event) {
  const finding = squash(event.finding);
  const twin = event.reason === undefined ? undefined : twinOf(state, event);
  return state.tasks[event.task].dispatches.map((id) => state.dispatches[id]).filter((one) => (
    one.role === 'coder' && one.finding !== undefined && squash(one.finding) === finding && one !== twin && !one.replacedBy && (isOpen(one) || outcomeOf(one) === 'done')
  ));
}

const NEEDS = 'A second fix needs a cause that no earlier fix had: investigate again, and send the investigation in investigation.';

/** What is wrong with the cause of a fix, whatever its reason: an investigation that cannot be one, or a second fix with no new cause. */
export function checkCause(state, event) {
  if (event.role !== 'coder') return [];
  const asked = event.investigation === undefined ? {} : investigationOf(state, event);
  if (asked.why) return [says(asked.why)];
  const earlier = event.finding === undefined ? [] : earlierFixes(state, event);
  if (earlier.length === 0) return [];
  const cause = causeOf(state, event);
  const base = `task #${event.task}, finding "${event.finding}"`;
  const same = cause === undefined ? earlier.at(-1) : earlier.find((one) => causeOf(state, one) !== undefined && sameCause(causeOf(state, one), cause));
  if (same === undefined) return [];
  const before = causeOf(state, same);
  const under = before === undefined ? 'with no cause' : `under the cause ${show(before)}`;
  return [says(`${base}: ${same.id} fixed it ${under}. This fix ${cause === undefined ? 'names none' : 'has the same cause'}. ${NEEDS}`)];
}
