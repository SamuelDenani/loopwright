/** Each check is `(state, event) -> problems`, pure: what the ledger refuses, with the reason. */
import { checkDispatch } from './check-dispatch.mjs';
import { checkTasks } from './check-tasks.mjs';
import { answeredProblems } from './criteria.mjs';
import { dispatchOf, notDone } from './keys.mjs';
import { shown } from './ids.mjs';

export const problem = (rule, what) => ({ rule, what });

const says = (rule) => (what) => problem(rule, what);
const registered = (state, id, say) => (state.tasks[id]?.registered ? [] : [say(`task ${shown(id)} is not registered`)]);
const ended = (state, id) => (state.tasks[id]?.merged ? 'merged' : state.tasks[id]?.closed ? 'closed' : null);

function checkReturn(state, { dispatch: id, answer }) {
  const dispatch = dispatchOf(state, id);
  const say = says('return');
  if (dispatch === undefined) return [say(`there is no dispatch ${id}; the ledger has ${state.order.join(', ') || 'none'}`)];
  if (dispatch.replacedBy) return [say(`${id} was replaced by ${dispatch.replacedBy}: its work is not on record. If it is on the branch, a review has to judge it.`)];
  if (dispatch.ended) return [say(`${id} ended without an answer, and the next dispatch of its work was told what it left: an answer after that is refused. Say it in a ruling, or in the brief of that dispatch.`)];
  if (dispatch.returned === null) return answer === undefined ? [] : answeredProblems(dispatch, answer);
  return [say(`${id} already came back (${dispatch.returned.answer.outcome}, ${dispatch.returned.at}): a dispatch returns once; the next work is a new dispatch`)];
}

function checkRuling(state, { task, dispatch: id }) {
  const say = says('ruling');
  const dispatch = dispatchOf(state, id);
  return [
    ...(task === undefined ? [] : registered(state, task, say)),
    ...(id !== undefined && dispatch === undefined ? [say(`there is no dispatch ${id}`)] : []),
    ...(dispatch !== undefined && task !== undefined && dispatch.task !== task ? [say(`${id} is a dispatch of task ${shown(dispatch.task)}, and the ruling names task ${shown(task)}`)] : []),
  ];
}

function checkForce(state, { task, over }) {
  const say = says('force');
  // `over` may be a task of another RFC: only `task` has to be known here.
  return [...(task === over ? [say('a task is not forced over itself')] : []), ...registered(state, task, say)];
}

/** A task ends once, with a merge or without one. */
const checkEnd = (type) => (state, { task }) => {
  const say = says(type);
  const found = registered(state, task, say);
  return found.length > 0 || !ended(state, task) ? found : [say(`task ${shown(task)} is ${ended(state, task)} already`)];
};

/** A task is approved while it is open; a plan is the dispatch of a planner that came back done. */
function checkApproval(state, event) {
  const say = says('approval');
  if (event.task !== undefined) return checkEnd('approval')(state, event);
  const dispatch = dispatchOf(state, event.dispatch);
  if (dispatch === undefined) return [say(`there is no dispatch ${event.dispatch}; the ledger has ${state.order.join(', ') || 'none'}`)];
  if (dispatch.role !== 'planner') return [say(`${dispatch.id} is a ${dispatch.role}: only the dispatch of a planner has a plan to accept`)];
  const why = notDone(dispatch);
  return why === null ? [] : [say(`${dispatch.id} has not come back done (${why})`)];
}

const CHECKS = { approval: checkApproval, tasks: checkTasks, dispatch: checkDispatch, return: checkReturn, ruling: checkRuling, force: checkForce, merged: checkEnd('merged'), closed: checkEnd('closed') };

export const checkEvent = (state, event) => CHECKS[event.type](state, event);
