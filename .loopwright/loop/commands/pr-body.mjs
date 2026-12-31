/** `loop pr-body --rfc <N> --task <id>`: the criteria with what was run and seen, the rulings, and what was not checked, as Markdown. */
import { usage } from '../lib/onboard-io.mjs';
import { refused } from '../lib/refusal.mjs';
import { notes, place } from '../lib/ledger/place.mjs';
import { prBody } from '../lib/ledger/pr-body.mjs';
import { readLedger } from '../lib/ledger/record.mjs';
import { taskArgs } from '../lib/ledger/task-args.mjs';

export const summary = 'The body of a task PR from its ledger: the criteria with what was run and seen, the rulings, what was not checked. It refuses nothing. --rfc <N> --task <id>.';

const USAGE = 'loop pr-body --rfc <N> --task <id>';

export function run(argv, ctx) {
  const args = taskArgs(argv);
  if (args === null) return usage(USAGE);
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  const { state, torn } = readLedger(found.file);
  const task = state.tasks[args.task];
  const body = task?.registered ? prBody(state, task) : `Task #${args.task} is not registered in the ledger of RFC ${args.rfc}.`;
  // Printed to be pasted: a note about the ledger goes in a comment, which a PR does not show.
  return { code: 0, out: [body, ...notes(torn).map((note) => `<!-- ${note} -->`)].join('\n') };
}
