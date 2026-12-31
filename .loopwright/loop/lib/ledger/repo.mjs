/** What the ledgers of a repo say about who holds a place: every RFC of the repo on this machine, read together. */
import { normalise, spells } from '../globs.mjs';
import { readMap } from '../map.mjs';
import { outcomeOf } from './keys.mjs';
import { orderOf } from './order.mjs';
import { readLedger } from './record.mjs';
import { ledgerFile, ledgersOf, repoKey } from './where.mjs';

const planOf = (task, state) => task.dispatches.map((id) => state.dispatches[id]).filter((one) => one.role === 'planner' && outcomeOf(one) === 'done').at(-1);

/** The paths of a task: those of its last plan that came back done, and before a plan those it was registered with. */
export const pathsOf = (task, state) => planOf(task, state)?.returned.answer.paths ?? task.paths;

/** The last plan that came back done, or undefined. */
export { planOf };

const ended = (task) => Boolean(task.merged || task.closed);

/** `{ problems }`, or `{ ledgers: [{ rfc, state, torn }] }` for each RFC of this repo that has a ledger. */
export function readRepo(ctx) {
  const key = repoKey(ctx.root);
  if (key.problems) return key;
  return { ledgers: ledgersOf(ctx.home, key).map((rfc) => ({ rfc, ...readLedger(ledgerFile(ctx.home, key, rfc)) })) };
}

const tasksOf = (ledgers, pick) => ledgers.flatMap(({ rfc, state }) => Object.values(state.tasks).flatMap((task) => pick(task, state, rfc)));

/** A task that had a dispatch and has not ended holds a place, a blocked one too: its branch still holds changes. */
export const runningOf = (ledgers) => tasksOf(ledgers, (task, state, rfc) => (task.dispatches.length > 0 && !ended(task) ? [{ rfc, id: task.id, title: task.title, paths: pathsOf(task, state), order: orderOf(task, state, rfc) }] : []));

export const mergedOf = (ledgers) => tasksOf(ledgers, (task, state, rfc) => (task.merged ? [{ rfc, id: task.id, title: task.title, paths: pathsOf(task, state), commit: task.merged.commit, files: task.merged.files ?? [] }] : []));

/** The tasks of one RFC that no dispatch has touched and that have not ended, in the order they were registered. */
export function freeOf({ rfc, state }) {
  return state.taskOrder.map((id) => state.tasks[id]).filter((task) => task.dispatches.length === 0 && !ended(task))
    .map(({ id, title, paths, waitsOn, closedBlockers, labels }) => ({ rfc, id, title, paths, waitsOn, closedBlockers, labels }));
}

/** Whether the RFC has tasks and every one of them is merged or closed. */
export const isFinished = ({ state }) => state.taskOrder.length > 0 && state.taskOrder.every((id) => ended(state.tasks[id]));

/** The shared files of the map, written the way a path is written; none without a map. */
export function sharedOf(root) {
  const list = readMap(root)?.shared;
  return Array.isArray(list) ? list.filter((path) => typeof path === 'string' && spells(path)).map(normalise) : [];
}

/** One line for each line that was skipped, in any ledger of the repo, since each could have held a task that runs. */
export const tornNotes = (ledgers) => ledgers.flatMap(({ rfc, torn }) => torn.map(({ line }) => `NOTE ledger: line ${line} of RFC ${rfc} is torn and was skipped`));
