/** What `loop ready` and `loop pr-body` start from: `--rfc <N> --task <id>` and nothing else, and the ledger of that RFC. */
import { usage, takeFlag } from '../onboard-io.mjs';
import { refused } from '../refusal.mjs';
import { readRfc, readTask } from './ids.mjs';
import { place } from './place.mjs';
import { readLedger } from './record.mjs';

function taskArgs(argv) {
  const { rest: other, value: rfc } = takeFlag(argv, '--rfc');
  const { rest, value: task } = takeFlag(other, '--task');
  const found = { rfc: readRfc(rfc), task: readTask(task) };
  return rest.length > 0 || found.rfc === undefined || found.task === undefined ? null : found;
}

/** `{ end }`, the answer that ends the command, or `{ args, state, torn, task }`: `task` is the task as the ledger has it, or undefined. */
export function openTask(argv, ctx, usageText) {
  const args = taskArgs(argv);
  if (args === null) return { end: usage(usageText) };
  const found = place(ctx, args.rfc);
  if (found.problems) return { end: refused(found.problems) };
  const { state, torn } = readLedger(found.file);
  return { args, state, torn, task: state.tasks[args.task] };
}
