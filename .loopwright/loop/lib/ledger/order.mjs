/**
 * Which of two tasks that hold a place goes on when their paths meet: the one that went first. A task with
 * a coder goes before one with only a plan, and within each the earlier first dispatch goes first; the
 * time is the event's own, so that tasks of two RFCs compare. The other waits. Merged tasks do not take part.
 */

const pad = (n) => String(n).padStart(9, '0');

/** A string that sorts as the order says, or undefined for a task that has not been dispatched. */
export function orderOf(task, state, rfc) {
  const sent = task.dispatches.map((id) => state.dispatches[id]);
  const first = sent.find((one) => one.role === 'coder') ?? sent[0];
  return first === undefined ? undefined : `${first.role === 'coder' ? 0 : 1}|${first.at}|${pad(rfc)}|${pad(task.id)}`;
}

/** Whether `mine` goes before `theirs`. A task with no order never goes before one that has an order. */
export const goesBefore = (mine, theirs) => mine !== undefined && (theirs === undefined || mine < theirs);
