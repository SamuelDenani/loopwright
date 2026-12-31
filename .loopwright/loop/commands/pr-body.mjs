/** `loop pr-body --rfc <N> --task <id>`: the criteria with what was run and seen, the rulings, and what was not checked, as Markdown. */
import { notes } from '../lib/ledger/place.mjs';
import { prBody } from '../lib/ledger/pr-body.mjs';
import { openTask } from '../lib/ledger/task-args.mjs';

export const summary = 'The body of a task PR from its ledger: the criteria with what was run and seen, the rulings, what was not checked. It refuses nothing. --rfc <N> --task <id>.';

const USAGE = 'loop pr-body --rfc <N> --task <id>';

export function run(argv, ctx) {
  const { end, args, state, torn, task } = openTask(argv, ctx, USAGE);
  if (end) return end;
  const body = task?.registered ? prBody(state, task) : `Task #${args.task} is not registered in the ledger of RFC ${args.rfc}.`;
  // Printed to be pasted: a note about the ledger goes in a comment, which a PR does not show.
  return { code: 0, out: [body, ...notes(torn).map((note) => `<!-- ${note} -->`)].join('\n') };
}
