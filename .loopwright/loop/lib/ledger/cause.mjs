/** The cause that a fix is made under, and the rule that a second fix of one finding needs another: pure, `(state, event) -> problems`. */
import { oneLine, squash } from '../fields.mjs';
import { problem } from './checks.mjs';
import { dispatchOf, isOpen, notDone, outcomeOf, twinOf } from './keys.mjs';
import { shown } from './ids.mjs';

const says = (what) => problem('dispatch', what);
// Two causes are the same when the place is, or the words are.
const sameCause = (a, b) => squash(a.at) === squash(b.at) || squash(a.what) === squash(b.what);
const show = ({ at, what }) => `"${oneLine(`${at}: ${what}`)}"`;

/** `{ named }` of the investigation that the event names, or `{ why }` when it cannot be the cause of this fix. */
function investigationOf(state, event) {
  const id = event.investigation;
  const named = dispatchOf(state, id);
  if (named === undefined) return { why: `investigation names ${id}, and there is no such dispatch` };
  if (named.task !== event.task) return { why: `investigation names ${id}, which is a dispatch of task ${shown(named.task)}, and this fix is of task ${shown(event.task)}` };
  if (named.role !== 'investigator') return { why: `investigation names ${id}, and ${id} is a ${named.role}, not an investigator` };
  const why = notDone(named);
  return why === null ? { named } : { why: `investigation names ${id}, which has not come back done (${why})` };
}

/** The cause of a dispatch: the one its brief gave, or the one of the investigation that it names. Undefined for none. */
export const causeOf = (state, event) => event.cause ?? (event.investigation === undefined ? undefined : investigationOf(state, event).named?.returned.answer.cause);

/** The lines of the finding of a coder dispatch: one string in an old ledger, none for a step with no finding. */
const linesOf = (dispatch) => [dispatch.finding ?? []].flat();
const holds = (dispatch, key) => linesOf(dispatch).some((one) => squash(one) === key);

/** The coder dispatches of the task that count as a fix: done, or out and not replaced, and not the one that this dispatch replaces. */
function fixesOf(state, event) {
  const twin = twinOf(state, event);
  return state.tasks[event.task].dispatches.map((id) => state.dispatches[id]).filter((one) => (
    one.role === 'coder' && one !== twin && !one.replacedBy && (isOpen(one) || outcomeOf(one) === 'done')
  ));
}

const NEEDS = 'A second fix needs a cause that no earlier fix had: investigate again, and send the investigation in investigation.';

/** The refusal of one line of the finding, or none: the earlier fix that it repeats is the latest when this fix names no cause, else the one that had the same cause. */
function repeated(state, event, fixes, text) {
  const cause = causeOf(state, event);
  const earlier = fixes.filter((one) => holds(one, squash(text)));
  const same = cause === undefined ? earlier.at(-1) : earlier.find((one) => causeOf(state, one) !== undefined && sameCause(causeOf(state, one), cause));
  if (same === undefined) return [];
  const before = causeOf(state, same);
  const under = before === undefined ? 'with no cause' : `under the cause ${show(before)}`;
  const fixing = isOpen(same) ? 'is fixing' : 'fixed';
  return [says(`task ${shown(event.task)}, finding "${oneLine(text)}": ${same.id} ${fixing} it ${under}. This fix ${cause === undefined ? 'names none' : 'has the same cause'}. ${NEEDS}`)];
}

/** What is wrong with the cause of a fix, whatever its reason: an investigation that cannot be one, or a line of the finding that a second fix repeats with no new cause. */
export function checkCause(state, event) {
  if (event.role !== 'coder') return [];
  const asked = event.investigation === undefined ? {} : investigationOf(state, event);
  if (asked.why) return [says(asked.why)];
  const fixes = linesOf(event).length === 0 ? [] : fixesOf(state, event);
  return linesOf(event).flatMap((text) => repeated(state, event, fixes, text));
}

/** The findings of a task that coders were sent to fix, one entry for each (by `squash`): its line as first written, and each dispatch that was sent for it with its outcome (null while it is out) and its cause (null for none). A replaced dispatch is not one. */
export function findingsOf(state, task) {
  const found = new Map();
  for (const one of task.dispatches.map((id) => state.dispatches[id]).filter((dispatch) => dispatch.role === 'coder' && !dispatch.replacedBy)) {
    for (const text of linesOf(one)) {
      const entry = found.get(squash(text)) ?? { line: oneLine(text), dispatches: [] };
      entry.dispatches.push({ dispatch: one.id, outcome: outcomeOf(one), cause: causeOf(state, one) ?? null });
      found.set(squash(text), entry);
    }
  }
  return [...found.values()];
}
