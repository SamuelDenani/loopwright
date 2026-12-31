/**
 * The rules of `loop ready`, as functions of the state of a task and of the facts of the folder
 * that the command gathered: the changed files, HEAD and what is not clean. Nothing here reads
 * a file or asks git.
 */
import { ownerIndex, matcher } from '../globs.mjs';
import { REST } from '../map.mjs';
import { problem } from './checks.mjs';
import { givenBy } from './criteria.mjs';

const says = (what) => problem('ready', what);
const short = (head) => head.slice(0, 7);

/** `[{ area, file }]`: each area that the changed files touch, with the first file that touches it. A shared file touches none. */
export function touchedAreas(map, files) {
  const shared = matcher(map.shared ?? []);
  const owner = ownerIndex(map.areas.map(({ id, paths }) => [id, paths]));
  const found = new Map();
  for (const file of files.filter((one) => !shared(one))) {
    const area = owner(file) ?? REST;
    if (!found.has(area)) found.set(area, file);
  }
  return [...found].map(([area, file]) => ({ area, file }));
}

/** The last branch review of an area has to exist, be approved, and be of the commit that is HEAD now. */
function areaProblems({ area, file, review, made }, head) {
  if (review === undefined) return [says(`area ${area} has no branch review, and the diff touches it (${file})`)];
  return [
    ...(review.verdict === 'approved' ? [] : [says(`the last branch review of ${area} (${review.dispatch}) asked for changes`)]),
    ...(made.head === head ? [] : [says(`the branch review of ${area} (${review.dispatch}) was made on ${short(made.head)}, and HEAD is ${short(head)}`)]),
  ];
}

/** Every criterion of the task needs a met answer in the last review of a touched area. A review that asked for changes is refused for that, and on its own line. */
function criteriaProblems(task, reviews) {
  const met = reviews.filter(({ made }) => made !== undefined).flatMap(({ made }) => givenBy(made).filter((one) => one.met).map(({ id }) => id));
  return task.criteria.filter(({ id }) => !met.includes(id))
    .map(({ id }) => says(`criterion ${id} is not answered as met by the branch reviews of the areas that the diff touches`));
}

function stillProblems(task, dirty) {
  return [
    ...(dirty.length === 0 ? [] : [says(`the tree is not clean: ${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? `, and ${dirty.length - 5} more` : ''}`)]),
    ...task.open.map((one) => says(`${one.dispatch} (${one.label}) is still open: ${one.work}`)),
    ...task.asks.map((one) => says(`${one.dispatch} ${one.outcome} waits for a ruling: ${one.text}`)),
  ];
}

/** `{ problems, reviews }`: what keeps the task from being ready, all of it, and the reviews that were counted. `dispatches` is `state.dispatches`. */
export function readyProblems({ task, dispatches, areas, head, dirty }) {
  const reviews = areas.map(({ area, file }) => {
    const review = task.branch[area];
    return { area, file, review, made: review === undefined ? undefined : dispatches[review.dispatch] };
  });
  const problems = [...reviews.flatMap((one) => areaProblems(one, head)), ...criteriaProblems(task, reviews), ...stillProblems(task, dirty)];
  return { problems, reviews };
}
