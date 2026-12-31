// What `tracker reconcile` does, the same on both trackers: it compares each task with the PRs that name it by a trailer.
import { TrackerError } from './errors.mjs';
import { safe } from './safe.mjs';

const CLOSED = ['done', 'abandoned'];

// A PR is merged or open, never both. `landing`: the one task that an RFC lands through, which only a PR into `branch` can finish.
function verdict(task, mine, branch) {
  const merged = mine.filter((pull) => pull.merged);
  const open = mine.filter((pull) => pull.open);
  if (open.length && merged.length) return { say: `PR #${merged[0].number} is merged and PR #${open[0].number} is still open` };
  if (open.length) return CLOSED.includes(task.state) ? { say: `${safe(task.state)}, but PR #${open[0].number} is still open` } : null;
  if (merged.length && !CLOSED.includes(task.state)) {
    const fit = task.landing ? merged.find((pull) => pull.base === branch) : merged[0];
    return fit ? { finish: fit } : { say: `PR #${merged[0].number} merged into ${safe(merged[0].base, 100)}, but an RFC lands only when its PR reaches ${branch}` };
  }
  return task.state === 'in_review' && !merged.length ? { say: 'in_review, but no open or merged PR carries its trailer' } : null;
}

/**
 * `tasks`: `{ ref, shown, state, landing, names }`, `names` being what a trailer calls the task; `names(pull)` is what a trailer of a PR calls.
 * Finishes a task whose PR merged and says what else disagrees; a refusal of one task does not stop the others and makes the exit code 1.
 * Everything that is not said is in order.
 */
export async function reconcileTasks({ rfc, tasks, pulls, names, branch, finish }) {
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
      if (!(error instanceof TrackerError) || error.code !== 1) throw error;
      refused = true;
      lines.push(`${task.shown}: not finished: ${error.message}`);
    }
  }
  const text = lines.length ? lines.join('\n') : `${rfc}: the tracker and the PRs agree`;
  if (refused) throw new TrackerError(text, 1);
  return text;
}
