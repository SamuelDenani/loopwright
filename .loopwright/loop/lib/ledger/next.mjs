/**
 * What may start, as one pure function: the tasks that are free, what runs and holds a place, the limit,
 * the shared files and the forces go in; `{ start, wait }` comes out. Commands gather the facts and print.
 * The law is AIPe's: blockers closed, no path of a running task, room under the limit.
 */
import { overlaps } from '../globs.mjs';
import { goesBefore } from './order.mjs';

const EVERYTHING = ['**'];
const ref = ({ rfc, id }) => ({ rfc, id });

/** What a task touches: no paths is everything, and a shared file is never a reason to wait. */
export const touches = (paths, shared) => (paths.length === 0 ? EVERYTHING : paths.filter((path) => !shared.includes(path)));

/** The first pair of paths, `{ ours, theirs }`, that can cover the same file, or null. When it cannot be excluded, it is an overlap. */
function clash(mine, other, shared) {
  const theirs = touches(other, shared);
  for (const ours of touches(mine, shared)) {
    const found = theirs.find((path) => overlaps(ours, path));
    if (found !== undefined) return { ours, theirs: found };
  }
  return null;
}

/** A force is one task over one other, and only with the person's words. */
const forceOf = (forces, id, over) => forces.find((one) => one.task === id && one.over === over && one.said.trim() !== '');

/**
 * What a task meets among those that hold a place: `{ clashes, forced, goes }`. A clash that the person forced,
 * for this pair alone, is in `forced` with the words. One with a task that went later (`order`, see order.mjs)
 * is in `goes`: this task goes on and the other waits.
 */
export function collide(task, held, { shared, forces }) {
  const clashes = [];
  const forced = [];
  const goes = [];
  for (const other of held) {
    const found = clash(task.paths, other.paths, shared);
    const force = found && forceOf(forces, task.id, other.id);
    if (force) forced.push({ over: other.id, said: force.said });
    else if (found && goesBefore(task.order, other.order)) {
      // The other task went later and was forced over this one, in its own ledger: it goes on, so nothing waits.
      if (!forceOf(forces, other.id, task.id)) goes.push({ kind: 'overlap', with: ref(other), ...found });
    } else if (found) clashes.push({ kind: 'overlap', with: ref(other), ...found });
  }
  return { clashes, forced, goes };
}

function reasonsOf(task, held, rest) {
  if (task.labels.includes('ops')) return { reasons: [{ kind: 'ops' }], forced: [] };
  const { clashes, forced } = collide(task, held, rest);
  const closedOn = task.closedBlockers ?? [];
  const open = task.waitsOn.filter((id) => !closedOn.includes(id));
  return {
    forced,
    reasons: [
      ...(open.length > 0 ? [{ kind: 'blocked', by: open }] : []),
      ...(closedOn.length > 0 ? [{ kind: 'closed', by: closedOn }] : []),
      ...clashes,
      ...(held.length >= rest.limit ? [{ kind: 'limit', limit: rest.limit, held: held.map(ref) }] : []),
    ],
  };
}

/**
 * `tasks`: the free ones, in the order they were registered, each `{ rfc, id, paths, waitsOn, closedBlockers, labels }`.
 * `running`: `{ rfc, id, paths }` for each task of any RFC that holds a place. `forces`: `{ task, over, said }`.
 * `start` has the tasks that may start together, and `wait` the others with all their `reasons`.
 */
export function law({ tasks, running, limit, shared, forces }) {
  const held = [...running];
  const start = [];
  const wait = [];
  for (const task of tasks) {
    const { reasons, forced } = reasonsOf(task, held, { limit, shared, forces });
    if (reasons.length > 0) {
      wait.push({ ...task, reasons });
    } else {
      start.push({ ...task, forced });
      held.push(task);
    }
  }
  return { start, wait };
}
