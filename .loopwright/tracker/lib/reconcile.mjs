// What `tracker reconcile` does, the same on both trackers: it compares each task with the PRs that name it by a trailer.
import { TrackerError } from './errors.mjs';
import { safe } from './safe.mjs';

const CLOSED = ['done', 'abandoned'];

const opened = (task, merged, open) => {
  if (merged) return { say: `PR #${merged.number} is merged and PR #${open.number} is still open` };
  return CLOSED.includes(task.state) ? { say: `${safe(task.state)}, but PR #${open.number} is still open` } : null;
};

// `landing`: the one task that an RFC lands through, which only a PR into `branch` can finish.
const merged = (task, pulls, branch) => {
  if (task.held) return { say: `PR #${pulls[0].number} is merged, but ${task.held}` };
  const fit = task.landing ? pulls.find((pull) => pull.base === branch) : pulls[0];
  return fit ? { finish: fit } : { say: `PR #${pulls[0].number} merged into ${safe(pulls[0].base, 100)}, but an RFC lands only when its PR reaches ${branch}` };
};

// A PR is merged or open, never both.
function verdict(task, mine, branch) {
  const done = mine.filter((pull) => pull.merged);
  const open = mine.find((pull) => pull.open);
  if (open) return opened(task, done[0], open);
  if (done.length && !CLOSED.includes(task.state)) return merged(task, done, branch);
  return task.state === 'in_review' && !done.length ? { say: 'in_review, but no open or merged PR carries its trailer' } : null;
}

/**
 * `tasks`: `{ ref, shown, state, landing, names, held }`, `names` being what a trailer calls the task and `held` why a person's own setting keeps it from being finished; `names(pull)` is what a trailer of a PR calls.
 * `also`: async, says more lines once the tasks are done (the issues that mirror them).
 * Finishes a task whose PR merged and says what else disagrees; a refusal of one task does not stop the others and makes the exit code 1.
 * Everything that is not said is in order.
 */
export async function reconcileTasks({ rfc, tasks, pulls, names, branch, finish, also }) {
  const lines = [];
  let refused = false;
  for (const task of tasks) {
    const found = verdict(task, pulls.filter((pull) => names(pull).some((name) => task.names.includes(name))), branch);
    if (found?.say) lines.push(`${task.shown}: ${found.say}. Left alone.`);
    if (!found?.finish) continue;
    try {
      await finish(task, found.finish);
      lines.push(`${task.shown}: finished, PR #${found.finish.number} merged into ${safe(found.finish.base, 100)}`);
    } catch (error) {
      if (!(error instanceof TrackerError) || error.code !== 1) {
        // What was done stays in front of the person, whatever stopped the rest.
        if (lines.length) error.message = `${lines.join('\n')}\n\n${error.message}`;
        throw error;
      }
      refused = true;
      lines.push(`${task.shown}: not finished: ${error.message}`);
    }
  }
  try {
    lines.push(...(await also?.() ?? []));
  } catch (error) {
    if (lines.length && !(error instanceof TrackerError && error.code === 1)) error.message = `${lines.join('\n')}\n\n${error.message}`;
    throw error;
  }
  const text = lines.length ? lines.join('\n') : `${rfc}: the tracker and the PRs agree`;
  if (refused) throw new TrackerError(text, 1);
  return text;
}
