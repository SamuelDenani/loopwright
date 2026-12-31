/** `loop ready --rfc <N> --task <id>`: exit 0 only when every area of the real diff has an approved review of this commit, and every criterion is met. */
import { usage } from '../lib/onboard-io.mjs';
import { refused } from '../lib/refusal.mjs';
import { readMap } from '../lib/map.mjs';
import { changedFiles } from '../lib/ledger/diff.mjs';
import { dirtyFiles, headOf } from '../lib/ledger/git.mjs';
import { notes, place } from '../lib/ledger/place.mjs';
import { readLedger } from '../lib/ledger/record.mjs';
import { readyProblems, touchedAreas } from '../lib/ledger/ready.mjs';
import { taskArgs } from '../lib/ledger/task-args.mjs';

export const summary = 'Whether a task is ready for review: every area that its diff touches has an approved review of this commit, and every criterion is met. --rfc <N> --task <id>.';

const USAGE = 'loop ready --rfc <N> --task <id>. Run it in the worktree of the task. It says nothing of the gate.';
const no = (what) => ({ code: 1, out: `REFUSED ready: ${what}` });

export function run(argv, ctx) {
  const args = taskArgs(argv);
  if (args === null) return usage(USAGE);
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  const { state, torn } = readLedger(found.file);
  const task = state.tasks[args.task];
  const map = readMap(ctx.root);
  if (!task?.registered) return no(`task #${args.task} is not registered in the ledger of RFC ${args.rfc}`);
  if (map === null) return no('there is no .loopwright/map.yml: run /onboard first');
  const areas = touchedAreas(map, changedFiles(ctx.root, state.base));
  const head = headOf(ctx.root);
  const { problems, reviews } = readyProblems({ task, dispatches: state.dispatches, areas, head, dirty: dirtyFiles(ctx.root) });
  const said = notes(torn);
  if (problems.length > 0) return { ...refused(problems), out: [refused(problems).out, ...said].join('\n') };
  const by = reviews.map(({ area, review }) => `${area} (${review.dispatch})`).join(', ');
  return { code: 0, out: [`ready: task #${task.id} on ${head.slice(0, 7)}, every criterion met by the branch reviews of ${by}`, ...said].join('\n') };
}
