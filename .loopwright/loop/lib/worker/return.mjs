/** `loop worker return <dispatch> --input <file|->`: the answer of a worker, kept whole in its run folder. It reads the ledger and never writes to it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readInput, splitInput } from '../onboard-io.mjs';
import { readReturn } from '../ledger/answer.mjs';
import { checkEvent } from '../ledger/checks.mjs';
import { dispatchOf } from '../ledger/keys.mjs';
import { place } from '../ledger/place.mjs';
import { readLedger } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { keepAnswer } from './keep-answer.mjs';
import { RETURN_USAGE } from './usage.mjs';

const RUN = '.loopwright/run';
const problem = (what) => refused([{ rule: 'worker-return', what }]);

/** The rfc that `loop worker open` wrote in the run folder of the dispatch, or undefined. */
function rfcOf(root, id) {
  try {
    return JSON.parse(readFileSync(join(root, RUN, id, 'dispatch.json'), 'utf8')).rfc;
  } catch {
    return undefined;
  }
}

function give(argv, ctx) {
  const { rest, input } = splitInput(argv);
  const args = parseWorker(rest, {}, { rfc: false });
  if (!args?.id || input === undefined) return { code: 2, out: RETURN_USAGE };
  const rfc = rfcOf(ctx.root, args.id);
  if (rfc === undefined) return problem(`there is no ${RUN}/${args.id}/dispatch.json here: run this in the worktree where the worker of ${args.id} was opened`);
  const found = place(ctx, rfc);
  if (found.problems) return refused(found.problems);
  const { state } = readLedger(found.file);
  const dispatch = dispatchOf(state, args.id);
  if (dispatch === undefined) return problem(`there is no dispatch ${args.id} on the ledger of RFC ${rfc}`);
  const message = readInput(input, ctx);
  const read = readReturn(message, dispatch.role, dispatch.id);
  const problems = read.problems.length > 0 ? read.problems : checkEvent(state, { type: 'return', dispatch: dispatch.id, answer: read.value });
  if (problems.length > 0) return refused(problems);
  const path = join(ctx.root, RUN, dispatch.id, 'answer.md');
  if (!keepAnswer(path, message)) return problem(`${dispatch.id} already has an answer, kept at ${path}: an answer is handed in once. If it is wrong, say so to the leader.`);
  return { code: 0, out: `${dispatch.id} answer kept at ${RUN}/${dispatch.id}/answer.md. The leader records it: end your turn now.` };
}

export { give as return };
