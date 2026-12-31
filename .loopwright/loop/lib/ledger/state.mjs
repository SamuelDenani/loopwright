/**
 * The state of an RFC, from its events. Pure: every check and every report reads this and never the
 * raw lines, so that they cannot disagree. A line that is lost leaves a task with no `tasks` line,
 * and that shows (`registered: false`) and does not stop anything.
 */
import { keyOf } from './keys.mjs';
import { settle } from './settle.mjs';

const fresh = (id) => ({ id, registered: false, title: null, paths: [], blockedBy: [], criteria: [], labels: [], merged: null, closed: null, dispatches: [], branch: {}, steps: {} });
const taskOf = (state, id) => (state.tasks[id] ??= fresh(id));

/** A review that came back done moves what is approved; work that came back done takes the approval of what it changed. */
function judge(task, dispatch, answer, byId) {
  const key = keyOf(dispatch, byId);
  if (dispatch.role === 'coder') {
    task.branch = {};
    delete task.steps[key];
  } else if (dispatch.role === 'reviewer' && dispatch.scope === 'branch') {
    task.branch[dispatch.area] = answer.verdict;
  } else if (dispatch.role === 'reviewer') {
    task.steps[key] = answer.verdict;
  }
}

const APPLY = {
  tasks(state, { base, tasks }) {
    state.base = base;
    for (const task of tasks) Object.assign(taskOf(state, task.id), task, { registered: true });
  },
  dispatch(state, event) {
    state.dispatches[event.id] = { ...event, returned: null };
    state.order.push(event.id);
    taskOf(state, event.task).dispatches.push(event.id);
    state.started = true;
  },
  return(state, { dispatch: id, answer, head, at }) {
    const dispatch = state.dispatches[id];
    if (dispatch === undefined || dispatch.returned !== null) return;
    dispatch.returned = { at, head, answer };
    if (answer.outcome === 'done') judge(taskOf(state, dispatch.task), dispatch, answer, state.dispatches);
  },
  ruling: (state, event) => state.rulings.push(event),
  force: (state, event) => state.forces.push(event),
  merged(state, { task, pr, commit, at }) {
    taskOf(state, task).merged = { pr, commit, at };
  },
  closed(state, { task, why, at }) {
    taskOf(state, task).closed = { why, at };
  },
};

/** The state: `{ base, started, tasks, dispatches, order, next, rulings, forces }`; each task has its `status`, `open`, `asks`, `waitsOn` and `rounds` worked out. */
export function stateOf(events) {
  const state = { base: null, started: false, tasks: {}, dispatches: {}, order: [], rulings: [], forces: [] };
  for (const event of events) APPLY[event.type](state, event);
  return settle(state);
}
