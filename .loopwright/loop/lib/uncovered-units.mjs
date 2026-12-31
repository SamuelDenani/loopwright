/** The source that no area covers, as the places that `add` takes: `dir/**` for a folder, the file itself in the root. */
import { posix } from 'node:path';
import { contains, matcher, ownerIndex } from './globs.mjs';
import { uncovered } from './survey.mjs';

/** `view` is the survey's `sourceView`; `offLimits` are paths that nobody writes in, which no area has to cover. */
export function uncoveredUnits(view, areas, offLimits = []) {
  const off = matcher(offLimits);
  const { unplaced } = uncovered(view, ownerIndex(areas.map(({ id, paths }) => [id, paths])));
  const units = new Set(unplaced.filter((file) => !off(file)).map((file) => (posix.dirname(file) === '.' ? file : `${posix.dirname(file)}/**`)));
  // A folder inside another that is listed is the other's.
  return [...units].filter((unit) => ![...units].some((other) => other !== unit && contains(other, unit))).sort();
}
