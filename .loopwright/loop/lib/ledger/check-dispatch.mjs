/** What the ledger refuses in a dispatch: work that is not there, that is over, that is repeated, or a review of what cannot be reviewed. */
import { problem } from './checks.mjs';
import { approvalProblems } from './approval.mjs';
import { checkCause } from './cause.mjs';
import { LIVE, dispatchOf, endedRun, keyOf, notDone, twinOf } from './keys.mjs';
import { shown } from './ids.mjs';

const says = (what) => problem('dispatch', what);

function reviewsOf(state, event) {
  return (event.reviews ?? []).flatMap((id) => {
    const named = dispatchOf(state, id);
    if (id === event.id) return [`reviews names ${id}, which is this very dispatch`];
    if (named === undefined) return [`reviews names ${id}, and there is no such dispatch`];
    if (named.task !== event.task) return [`reviews names ${id}, which is a dispatch of task ${shown(named.task)}, and this is a review of task ${shown(event.task)}`];
    if (named.role === 'reviewer') return [`reviews names ${id}, which is a review: a review is of work, and not of a review`];
    const why = notDone(named);
    return why === null ? [] : [`reviews names ${id}, which has not come back done (${why})`];
  }).map(says);
}

const AGAIN = 'say why it is done again with --reason';
const approved = (review) => review?.verdict === 'approved';

/** The work is done already: a step that is approved, an area whose review is approved with no code since, or a plan for an approved task. */
function finished(task, event, key) {
  const step = `step ${key.slice(5)} of task ${shown(task.id)} is approved: ${AGAIN}`;
  const area = `the review of ${event.area} for task ${shown(task.id)} is approved and no code came since: say why it is reviewed again with --reason`;
  const found = {
    coder: event.step && approved(task.steps[key]) ? step : null,
    planner: task.status === 'approved' ? `task ${shown(task.id)} is approved: ${AGAIN}` : null,
    reviewer: approved(event.scope === 'branch' ? task.branch[event.area] : task.steps[key]) ? (event.scope === 'branch' ? area : step) : null,
  }[event.role];
  return found ? [found] : [];
}

/** What is wrong with the work itself: its task and whether a person approved it, its criteria and what it reviews. Needs nothing of the brief but what it says. */
export function checkWork(state, event) {
  const task = state.tasks[event.task];
  if (!task?.registered) return [says(`task ${shown(event.task)} is not registered: record the approved set with loop ledger tasks first`)];
  const ended = task.merged ? 'merged' : task.closed ? 'closed' : null;
  if (ended) return [says(`task ${shown(task.id)} is ${ended}: nothing is dispatched on it`)];
  const own = task.criteria.map(({ id }) => id);
  const unknown = event.criteria.filter((id) => !own.includes(id)).map((id) => says(`criterion ${id} is not one of task ${shown(task.id)}, which has ${own.join(', ')}`));
  return [...approvalProblems(task).map(says), ...unknown, ...reviewsOf(state, event)];
}

/** Two workers that ended on the same work stop it: a third needs a ruling by the author that names the last one. */
function endedProblems(state, event) {
  const run = endedRun(state, event);
  const last = run.at(-1);
  if (run.length < 2 || state.rulings.some(({ by, dispatch }) => by === 'author' && dispatch === last.id)) return [];
  const names = `${run.slice(0, -1).map(({ id }) => id).join(', ')} and ${last.id}`;
  return [says(`${names} ended without an answer on this work: it goes to the person. A dispatch of it needs a ruling by the author that names ${last.id} (loop ledger ruling, with "by": "author" and "dispatch": "${last.id}")`)];
}

/**
 * A reason says that the agent is gone, and a session that is still live is not: an opened one is waited for or ended
 * first, and one not confirmed as started is opened again, which looks for its session. A dispatch that waits for room
 * has no session, so a reason is allowed. `rfc`: the number for the commands, when the caller has it.
 */
function liveProblems(state, twin, rfc = '<N>') {
  const worker = twin && Object.hasOwn(state.workers, twin.id) ? state.workers[twin.id] : undefined;
  if (!LIVE.includes(worker?.state)) return [];
  const way = worker.state === 'opening'
    ? `open it again with loop worker open ${twin.id} --rfc ${rfc} (it looks for its session first)`
    : `wait for it, or end it first with loop worker end ${twin.id} --rfc ${rfc}`;
  return [says(`worker ${twin.id} is still live (${worker.state}), so its agent is not gone: ${way}`)];
}

/** The work, and then whether it is being done or is done already, which only a reason allows. */
export function checkDispatch(state, event, rfc) {
  const found = [...checkWork(state, event), ...checkCause(state, event), ...endedProblems(state, event)];
  const twin = twinOf(state, event);
  if (found.length > 0) return found;
  if (event.reason !== undefined) return liveProblems(state, twin, rfc);
  const task = state.tasks[event.task];
  if (twin !== undefined) return [says(`${twin.id} is the same dispatch and has not come back: if its agent is gone, say so with --reason`)];
  return finished(task, event, keyOf(event, state.dispatches)).map(says);
}
