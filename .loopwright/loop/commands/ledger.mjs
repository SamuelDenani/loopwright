/** `loop ledger <event> --rfc <N>`: what was dispatched, what came back and what was decided, written by a command that can say no. */
import { splitInput, takeFlag, usage } from '../lib/onboard-io.mjs';
import { refused } from '../lib/refusal.mjs';
import { readRfc, shown } from '../lib/ledger/ids.mjs';
import { labelOf } from '../lib/ledger/keys.mjs';
import { TYPES } from '../lib/ledger/file.mjs';
import { make } from '../lib/ledger/make.mjs';
import { makeDispatch } from '../lib/ledger/make-dispatch.mjs';
import { notes, place } from '../lib/ledger/place.mjs';
import { record } from '../lib/ledger/record.mjs';

export const summary = 'Record an event of an RFC: tasks, approval, dispatch, return, ruling, force, merged, closed. It refuses what is not proven. --rfc <N> --input <file|->.';

const USAGE = [
  `loop ledger <${TYPES.join('|')}> --rfc <N> --input <file|->.`,
  'dispatch also takes --reason <why> and --json. return takes --dispatch <id>, and its input is the message of the agent.',
  'dispatch and return run in the worktree of the task, because head is the commit of the folder where they run.',
  'a fix is only for what belongs to no step: the fix of a finding in a step is a new coder dispatch with the same step.',
].join('\n');

/** The arguments, or null when they are not those of the event. */
function parse([event, ...argv]) {
  const { rest: a, input } = splitInput(argv);
  const { rest: b, value: rfc } = takeFlag(a, '--rfc');
  const { rest: c, value: dispatch } = takeFlag(b, '--dispatch');
  const { rest: d, value: reason } = takeFlag(c, '--reason');
  const json = d.includes('--json');
  const wrong = [
    !TYPES.includes(event), readRfc(rfc) === undefined, input === undefined, d.some((arg) => arg !== '--json'),
    event !== 'dispatch' && (reason !== undefined || json), (event === 'return') === (dispatch === undefined),
  ];
  return wrong.some(Boolean) ? null : { event, rfc: readRfc(rfc), input, dispatch, reason, json };
}

const SAY = {
  tasks: ({ tasks }) => `recorded tasks: ${tasks.map(({ id }) => shown(id)).join(', ')}`,
  return: ({ dispatch, answer }) => `recorded return of ${dispatch}: ${answer.outcome}`,
  dispatch: ({ id, prompt, model, role, persona, area }, json, torn) => (json
    ? JSON.stringify({ id, prompt, model, label: labelOf({ role, persona, area }), torn })
    : [`id: ${id}`, `prompt: ${prompt}`, `model: ${model}`, `label: ${labelOf({ role, persona, area })}`].join('\n')),
};
const say = (event, json, torn) => (SAY[event.type] ?? ((one) => `recorded ${one.type}`))(event, json, torn);

export async function run(argv, ctx) {
  const args = parse(argv);
  if (args === null) return usage(USAGE);
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  const made = args.event === 'dispatch' ? makeDispatch(args, ctx, found) : make[args.event](args, ctx);
  if (made.problems) return refused(made.problems);
  const result = await record(found.file, made.decide);
  const body = result.problems ? refused(result.problems) : { code: 0, out: say(result.event, args.json, result.torn) };
  if (args.json && !result.problems) return body;
  return { code: body.code, out: [body.out, ...(result.notes ?? []), ...notes(result.torn)].join('\n') };
}
