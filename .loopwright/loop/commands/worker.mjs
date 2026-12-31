/** `loop worker <subcommand>`: the specialists as sessions of Agentistics. Each subcommand is a file under lib/worker/. */
import { check, CHECK_USAGE } from '../lib/worker/check.mjs';
import { guard, GUARD_USAGE } from '../lib/worker/guard.mjs';

export const summary = 'Worker mode: check that this machine can open the specialists as Agentistics sessions, and guard what a worker may run.';

const SUBCOMMANDS = { check, guard };
const USAGE = [CHECK_USAGE, GUARD_USAGE];

export function run([name, ...argv], ctx) {
  if (!Object.hasOwn(SUBCOMMANDS, name ?? '')) return { code: 2, out: `loop worker: ${name === undefined ? 'needs a subcommand' : `no subcommand "${name}"`}.\n${USAGE.join('\n')}` };
  return SUBCOMMANDS[name](argv, ctx);
}
