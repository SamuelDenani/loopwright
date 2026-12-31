/**
 * The state of an RFC, from its events. Pure: every check and every report reads this and never the
 * raw lines, so that they cannot disagree. A line that is lost leaves a task with no `tasks` line,
 * and that shows (`registered: false`) and does not stop anything.
 */
import { dispatchOf, keyOf } from './keys.mjs';
import { settle } from './settle.mjs';

const fresh = (id) => ({ id, registered: false, title: null, paths: [], blockedBy: [], criteria: [], labels: [], textHash: null, approval: null, merged: null, closed: null, dispatches: [], branch: {}, steps: {} });
const taskOf = (state, id) => (state.tasks[id] ??= fresh(id));

/** A review that came back done moves what is approved; work that came back done takes the approval of what it changed. */
function judge(task, dispatch, answer, byId) {
  const key = keyOf(dispatch, byId);
  const review = { verdict: answer.verdict, dispatch: dispatch.id, findings: answer.findings ?? [] };
  if (dispatch.role === 'coder') {
    task.branch = {};
    delete task.steps[key];
  } else if (dispatch.role === 'reviewer' && dispatch.scope === 'branch') {
    task.branch[dispatch.area] = review;
  } else if (dispatch.role === 'reviewer') {
    task.steps[key] = review;
  }
}

const APPLY = {
  tasks(state, { base, tasks }) {
    state.base = base;
    for (const task of tasks) {
      Object.assign(taskOf(state, task.id), { textHash: null }, task, { registered: true });
      if (!state.taskOrder.includes(task.id)) state.taskOrder.push(task.id);
    }
  },
  dispatch(state, event) {
    const twin = dispatchOf(state, event.replaces);
    if (twin !== undefined && twin.returned === null) twin.replacedBy = event.id;
    state.dispatches[event.id] = { ...event, returned: null, replacedBy: null };
    state.order.push(event.id);
    taskOf(state, event.task).dispatches.push(event.id);
    state.started = true;
  },
  return(state, { dispatch: id, answer, head, at }) {
    const dispatch = dispatchOf(state, id);
    if (dispatch === undefined || dispatch.returned !== null || dispatch.replacedBy || dispatch.ended) return;
    dispatch.returned = { at, head, answer };
    if (answer.outcome === 'done') judge(taskOf(state, dispatch.task), dispatch, answer, state.dispatches);
  },
  approval(state, { task, dispatch, hash, at, by, who, where }) {
    // The last approval of a task is the one that counts, and so is the last acceptance of a plan.
    if (task === undefined) state.accepted[dispatch] = { at, by, who, where };
    else taskOf(state, task).approval = { at, by, who, where, hash };
  },
  // The last state of a dispatch is the one that counts.
  worker(state, { dispatch, state: now, cwd, session, why, patch, head, at }) {
    state.workers[dispatch] = { state: now, cwd, at, ...(session ? { session } : {}), ...(why ? { why } : {}), ...(patch ? { patch } : {}), ...(head ? { head } : {}) };
    const out = dispatchOf(state, dispatch);
    // An ended dispatch is out of the work for good: no answer comes after it.
    if (now === 'ended' && out && out.returned === null && !out.replacedBy) out.ended = { at, why, patch, head };
  },
  ruling: (state, event) => state.rulings.push(event),
  force(state, event, at) {
    state.forces.push(event);
    state.forceAt.push(at);
  },
  merged(state, { task, pr, commit, files, at }) {
    taskOf(state, task).merged = { pr, commit, ...(files ? { files } : {}), at };
    state.started = true;
  },
  closed(state, { task, why, at }, line) {
    taskOf(state, task).closed = { why, at };
    state.closedAt[task] = line;
    state.started = true;
  },
};

/** The state: `{ base, started, tasks, taskOrder, dispatches, order, next, rulings, forces, accepted }`, `accepted` being the acceptance of each plan by its dispatch id, `taskOrder` being the ids in the order they were registered; each task has its `status`, `open`, `asks`, `waitsOn`, `rounds` and `review` worked out. */
export function stateOf(events) {
  const state = { base: null, started: false, tasks: {}, taskOrder: [], dispatches: {}, order: [], rulings: [], forces: [], accepted: {}, workers: {}, forceAt: [], closedAt: {} };
  // `forceAt` and `closedAt` are the place of each event among the events, which order a force and a close that share a time.
  events.forEach((event, at) => APPLY[event.type](state, event, at));
  return settle(state);
}
