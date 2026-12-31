/** A real diff set against what was declared and against the other tasks: pure, from facts that the command gathered. */
import { matcher } from '../globs.mjs';

const EVERYTHING = ['**'];
const covers = (paths) => matcher(paths.length === 0 ? EVERYTHING : paths);
const ref = ({ rfc, id }) => ({ rfc, id });
const forcedOver = (forces, id, over) => forces.some((one) => one.task === id && one.over === over && one.said.trim() !== '');

/**
 * `changed`: the files of the diff. `paths`: those the task declared. `others`: the tasks that run and the
 * merged ones that are not in this branch yet, each `{ rfc, id, status, paths, sharedChanged }`.
 * Gives `outside` (files nobody declared), `collisions` (files that another task covers: update onto it,
 * and review again as merged) and `regenerate` (shared files that a merged task changed too).
 * A shared file is never outside and never collides.
 */
export function judgeDiff({ id, changed, paths, shared, others, forces }) {
  const own = changed.filter((file) => !shared.includes(file));
  const declared = covers(paths);
  const collisions = others
    .filter((other) => !forcedOver(forces, id, other.id))
    .map((other) => ({ with: ref(other), status: other.status, files: own.filter(covers(other.paths)) }))
    .filter(({ files }) => files.length > 0);
  const regenerate = changed.filter((file) => shared.includes(file))
    .map((file) => ({ file, by: others.filter((other) => other.status === 'merged' && other.sharedChanged.includes(file)).map(ref) }))
    .filter(({ by }) => by.length > 0);
  return { outside: own.filter((file) => !declared(file)), collisions, regenerate };
}
