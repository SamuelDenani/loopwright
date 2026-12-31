/** The paths of a task after its plan, set against what runs: pure, from the state and the facts. */
import { matcher } from '../globs.mjs';
import { collide } from './next.mjs';
import { pathsOf, planOf } from './repo.mjs';

/**
 * `{ task, source, plan, paths, added, clashes, forced }`: `source` is `plan` or `registered`, `plan` the id of the
 * dispatch whose paths these are, `added` the paths that the plan has and the registered ones do not cover.
 * `running` leaves out the task itself.
 */
export function checkPlan({ task, state, running, shared, forces }) {
  const plan = planOf(task, state);
  const paths = pathsOf(task, state);
  const covered = matcher(task.paths);
  const { clashes, forced } = collide({ id: task.id, paths }, running, { shared, forces });
  return {
    task: task.id, title: task.title, source: plan ? 'plan' : 'registered', plan: plan?.id ?? null, paths,
    added: plan ? paths.filter((path) => !covered(path)) : [], clashes, forced,
  };
}
