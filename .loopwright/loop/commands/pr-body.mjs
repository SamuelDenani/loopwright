/** `loop pr-body --rfc <N> --task <id>`: the criteria with what was run and seen, the rulings, and what was not checked, as Markdown. */
import { notes } from '../lib/ledger/place.mjs';
import { prBody } from '../lib/ledger/pr-body.mjs';
import { readyNow } from '../lib/ledger/ready-now.mjs';
import { openTask } from '../lib/ledger/task-args.mjs';
import { shown } from '../lib/ledger/ids.mjs';

export const summary = 'The body of a task PR from its ledger: the criteria with what was run and seen, the rulings, what was not checked. It refuses nothing. --rfc <N> --task <id>.';

const USAGE = 'loop pr-body --rfc <N> --task <id>';

/** Whether `loop ready` would say yes now, or why this folder cannot say: with no review yet, git is not asked. */
function readiness(ctx, state, task) {
  if (Object.keys(task.branch).length === 0) return { ready: false, note: [] };
  try {
    const now = readyNow(ctx, state, task);
    return { ready: now !== null && now.problems.length === 0, note: [] };
  } catch {
    // The reason is not written: the body is public, and an error holds paths of this machine. `loop ready` prints it on the terminal.
    return { ready: false, note: ["Not checked has everyone's: git could not say what the diff touches. Run loop ready to see why."] };
  }
}

export function run(argv, ctx) {
  const { end, args, state, torn, task } = openTask(argv, ctx, USAGE);
  if (end) return end;
  if (!task?.registered) return { code: 0, out: `Task ${shown(args.task)} is not registered in the ledger of RFC ${args.rfc}.` };
  // The notes of the ledger are comments inside the part that a later body replaces: they are not lines of the PR.
  const { ready, note } = readiness(ctx, state, task);
  return { code: 0, out: prBody(state, task, { home: ctx.home, notes: [...notes(torn), ...note], ready }) };
}
