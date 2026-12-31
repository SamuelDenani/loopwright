/** A real diff set against what was declared and against the other tasks: pure, from facts that the command gathered. */
import { covers } from '../globs.mjs';
import { goesBefore } from './order.mjs';
import { isSpecOf } from './spec.mjs';

const ref = ({ rfc, id }) => ({ rfc, id });
const forcedOver = (forces, id, over) => forces.some((one) => one.task === id && one.over === over && one.said.trim() !== '');
/** No paths is everything. */
const reaches = (paths, file) => paths.length === 0 || paths.some((path) => covers(path, file));

/**
 * `changed`: the files of the diff. `paths`: those the task declared. `others`: the tasks that run and the
 * merged ones that are not in this branch yet, each `{ rfc, id, status, paths, sharedChanged, order }`.
 * `baseChanged`: what the base changed since the branch left it. `order`: that of this task.
 * Gives `outside` (files nobody declared), `collisions` (files that another task covers: update onto it,
 * and review again as merged), `waiting` (files of a running task that went later, which waits for this one)
 * and `regenerate` (shared files that the base or a merged task changed too, with the merged tasks that are known).
 * A shared file, and the spec of this task, are never outside and never collide.
 * A force that a task recorded over this one means that it goes on: it is not in `waiting`.
 */
export function judgeDiff({ id, changed, paths, shared, others, forces, baseChanged, order }) {
  const own = changed.filter((file) => !shared.includes(file) && !isSpecOf(id, file));
  const later = (other) => other.status === 'running' && goesBefore(order, other.order);
  const met = others
    .filter((other) => !forcedOver(forces, id, other.id) && !(later(other) && forcedOver(forces, other.id, id)))
    .map((other) => ({ other, found: { with: ref(other), status: other.status, files: own.filter((file) => reaches(other.paths, file)) } }))
    .filter(({ found }) => found.files.length > 0);
  const regenerate = changed.filter((file) => shared.includes(file))
    .map((file) => ({ file, by: others.filter((other) => other.status === 'merged' && other.sharedChanged.includes(file)).map(ref) }))
    .filter(({ file, by }) => by.length > 0 || baseChanged.includes(file));
  return {
    outside: own.filter((file) => !reaches(paths, file)),
    collisions: met.filter(({ other }) => !later(other)).map(({ found }) => found),
    waiting: met.filter(({ other }) => later(other)).map(({ found }) => found),
    regenerate,
  };
}
