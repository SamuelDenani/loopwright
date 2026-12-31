/** What the ledger refuses in a set of tasks: a blocker that is nowhere, a circle, and a task that has ended being changed. */
import { problem } from './checks.mjs';
import { readTask, shown } from './ids.mjs';

const says = (what) => problem('tasks', what);
const unchanged = (a, b) => JSON.stringify([a.title, a.paths, a.blockedBy, a.criteria, a.labels]) === JSON.stringify([b.title, b.paths, b.blockedBy, b.criteria, b.labels]);
// A text counts once both sides have one: a task that was registered with none may get its text.
const same = (a, b) => unchanged(a, b) && (a.textHash == null || b.textHash == null || a.textHash === b.textHash);

/** The ids of the first circle that the graph (`id => [blockers]`) has, in order and closed, or null. */
function circleIn(graph) {
  const clear = new Set();
  const walk = (id, path) => {
    if (path.includes(id)) return [...path.slice(path.indexOf(id)), id];
    if (clear.has(id)) return null;
    const found = (graph[id] ?? []).map((next) => walk(next, [...path, id])).find(Boolean) ?? null;
    clear.add(id);
    return found;
  };
  return Object.keys(graph).map((id) => walk(readTask(id), [])).find(Boolean) ?? null;
}

function oneTask(state, ids, task) {
  const known = (id) => ids.includes(id) || state.tasks[id]?.registered;
  const old = state.tasks[task.id];
  const ended = old?.merged ? 'merged' : old?.closed ? 'closed' : null;
  return [
    ...task.blockedBy.filter((id) => id === task.id).map(() => says(`${shown(task.id)} is blocked by itself`)),
    ...task.blockedBy.filter((id) => id !== task.id && !known(id)).map((id) => says(`${shown(task.id)} is blocked by ${shown(id)}, which is not in the set or in the ledger`)),
    ...(ended && !same(old, task) ? [says(`${shown(task.id)} is ${ended}, and a task that is ${ended} is not changed`)] : []),
    ...task.criteria.map(({ id }) => id).filter((id, at, all) => all.indexOf(id) !== at).map((id) => says(`${shown(task.id)} has the criterion ${id} twice`)),
  ];
}

const startedWith = (state, base) => (state.started && state.base !== null && base !== state.base ? [says(`the base is ${state.base} and a task has started: it is not changed to ${base}`)] : []);

export function checkTasks(state, { base, tasks }) {
  const ids = tasks.map(({ id }) => id);
  const twice = ids.filter((id, at) => ids.indexOf(id) !== at);
  const found = [...[...new Set(twice)].map((id) => says(`${shown(id)} is in the set twice`)), ...tasks.flatMap((task) => oneTask(state, ids, task)), ...startedWith(state, base)];
  if (found.length > 0) return found;
  const graph = { ...Object.fromEntries(Object.values(state.tasks).map(({ id, blockedBy }) => [id, blockedBy])), ...Object.fromEntries(tasks.map(({ id, blockedBy }) => [id, blockedBy])) };
  const circle = circleIn(graph);
  return circle === null ? [] : [says(`tasks block each other in a circle: ${circle.map(shown).join(', ')}`)];
}
