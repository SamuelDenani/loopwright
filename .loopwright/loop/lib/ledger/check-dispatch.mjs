/** What the ledger refuses in a dispatch: work that is not there, that is over, that is repeated, or a review of what cannot be reviewed. */
import { problem } from './checks.mjs';
import { keyOf, outcomeOf, sameWork } from './keys.mjs';

const says = (what) => problem('dispatch', what);

function reviewsOf(state, event) {
  return (event.reviews ?? []).flatMap((id) => {
    const named = state.dispatches[id];
    if (id === event.id) return [`reviews names ${id}, which is this very dispatch`];
    if (named === undefined) return [`reviews names ${id}, and there is no such dispatch`];
    if (named.task !== event.task) return [`reviews names ${id}, which is a dispatch of task #${named.task}, and this is a review of task #${event.task}`];
    if (named.role === 'reviewer') return [`reviews names ${id}, which is a review: a review is of work, and not of a review`];
    const outcome = outcomeOf(named);
    return outcome === 'done' ? [] : [`reviews names ${id}, which has not come back done (${outcome === null ? 'it is still open' : `it came back ${outcome}`})`];
  }).map(says);
}

/** The work is done already, or it is being done: both need a word from whoever asks again. */
function again(state, task, event) {
  const key = keyOf(event, state.dispatches);
  const open = task.dispatches.map((id) => state.dispatches[id]).find((one) => one.returned === null && sameWork(one, event, state.dispatches));
  if (task.steps[key] === 'approved') return [`step ${key.slice(5)} of task #${task.id} is approved: say why it is done again with --reason`];
  if (task.status === 'approved') return [`task #${task.id} is approved: say why it is done again with --reason`];
  return open === undefined ? [] : [`${open.id} is the same dispatch and has not come back: if its agent is gone, say so with --reason`];
}

export function checkDispatch(state, event) {
  const task = state.tasks[event.task];
  if (!task?.registered) return [says(`task #${event.task} is not registered: record the approved set with loop ledger tasks first`)];
  const ended = task.merged ? 'merged' : task.closed ? 'closed' : null;
  if (ended) return [says(`task #${task.id} is ${ended}: nothing is dispatched on it`)];
  const own = task.criteria.map(({ id }) => id);
  const unknown = event.criteria.filter((id) => !own.includes(id)).map((id) => says(`criterion ${id} is not one of task #${task.id}, which has ${own.join(', ')}`));
  return [...unknown, ...reviewsOf(state, event), ...(event.reason === undefined ? again(state, task, event).map(says) : [])];
}
