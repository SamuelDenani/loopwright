/** `loop answer --role <role> --input <file|->`: what an agent sent back, checked, and printed as JSON that nobody has to parse out of prose. */
import { readAnswer } from '../lib/outcome.mjs';
import { ROLES } from '../lib/brief.mjs';
import { readInput, splitInput, takeFlag, usage } from '../lib/onboard-io.mjs';
import { refused } from '../lib/refusal.mjs';

export const summary = 'Check what an agent sent back: one json block with one of four outcomes. Prints it as JSON.';

export function run(argv, ctx) {
  const { rest, input } = splitInput(argv);
  const { rest: extra, value: role } = takeFlag(rest, '--role');
  if (extra.length > 0 || role === undefined || input === undefined) return usage(`loop answer: it takes --role <${ROLES.join('|')}> and --input <file|->, the message of the agent.`);
  if (!ROLES.includes(role)) return refused([{ rule: 'answer', what: `role "${role}" is none of ${ROLES.join(', ')}` }]);
  const { problems, value } = readAnswer(readInput(input, ctx), role);
  return problems.length > 0 ? refused(problems) : { code: 0, out: JSON.stringify(value, null, 2) };
}
