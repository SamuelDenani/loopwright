/** What `loop ready` asks of a task in this folder, now: the areas that the diff touches, HEAD, and what keeps the task from being ready. */
import { readMap } from '../map.mjs';
import { changedFiles } from './diff.mjs';
import { dirtyFiles, headOf } from './git.mjs';
import { isSpecOf } from './spec.mjs';
import { readyProblems, touchedAreas } from './ready.mjs';

/** `{ head, problems, reviews }`, or `null` when the folder has no map. The spec of the task is the loop's own file: no area is asked to review it. */
export function readyNow(ctx, state, task) {
  const map = readMap(ctx.root);
  if (map === null) return null;
  const areas = touchedAreas(map, changedFiles(ctx.root, state.base).filter((file) => !isSpecOf(task.id, file)));
  const head = headOf(ctx.root);
  return { head, ...readyProblems({ task, dispatches: state.dispatches, areas, head, dirty: dirtyFiles(ctx.root) }) };
}
