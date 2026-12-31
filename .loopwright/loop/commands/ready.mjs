/** `loop ready --rfc <N> --task <id>`: exit 0 only when every area of the real diff has an approved review of this commit, and every criterion is met. */
import { refused } from '../lib/refusal.mjs';
import { readMap } from '../lib/map.mjs';
import { changedFiles } from '../lib/ledger/diff.mjs';
import { dirtyFiles, headOf } from '../lib/ledger/git.mjs';
import { notes } from '../lib/ledger/place.mjs';
import { isSpecOf } from '../lib/ledger/spec.mjs';
import { readyProblems, touchedAreas } from '../lib/ledger/ready.mjs';
import { openTask } from '../lib/ledger/task-args.mjs';

export const summary = 'Whether a task is ready for review: every area that its diff touches has an approved review of this commit, and every criterion is met. --rfc <N> --task <id>.';

const USAGE = 'loop ready --rfc <N> --task <id>. Run it in the worktree of the task. It says nothing of the gate.';
const no = (what) => ({ code: 1, out: `REFUSED ready: ${what}` });

export function run(argv, ctx) {
  const { end, args, state, torn, task } = openTask(argv, ctx, USAGE);
  if (end) return end;
  const map = readMap(ctx.root);
  if (!task?.registered) return no(`task #${args.task} is not registered in the ledger of RFC ${args.rfc}`);
  if (map === null) return no('there is no .loopwright/map.yml: run /onboard first');
  // The spec of the task is the loop's own file: no area is asked to review it.
  const areas = touchedAreas(map, changedFiles(ctx.root, state.base).filter((file) => !isSpecOf(task.id, file)));
  const head = headOf(ctx.root);
  const { problems, reviews } = readyProblems({ task, dispatches: state.dispatches, areas, head, dirty: dirtyFiles(ctx.root) });
  if (problems.length > 0) return { code: 1, out: [refused(problems).out, ...notes(torn)].join('\n') };
  const by = reviews.map(({ area, review }) => `${area} (${review.dispatch})`).join(', ');
  return { code: 0, out: [`ready: task #${task.id} on ${head.slice(0, 7)}, every criterion met by the branch reviews of ${by}`, ...notes(torn)].join('\n') };
}
