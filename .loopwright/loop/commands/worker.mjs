/** `loop worker <subcommand>`: the specialists as sessions of Agentistics. Each subcommand is a file under lib/worker/. */
import { CHECK_USAGE, GUARD_USAGE, OPEN_USAGE } from '../lib/worker/usage.mjs';

export const summary = 'Worker mode: check that this machine can open the specialists as Agentistics sessions, open one for a dispatch, and guard what a worker may run.';

// Loaded when asked for: the guard runs on every call of a worker, and must start on a clone where no package is installed.
const SUBCOMMANDS = { check: () => import('../lib/worker/check.mjs'), open: () => import('../lib/worker/open.mjs'), guard: () => import('../lib/worker/guard.mjs') };
const USAGE = [CHECK_USAGE, OPEN_USAGE, GUARD_USAGE];

export async function run([name, ...argv], ctx) {
  if (!Object.hasOwn(SUBCOMMANDS, name ?? '')) return { code: 2, out: `loop worker: ${name === undefined ? 'needs a subcommand' : `no subcommand "${name}"`}.\n${USAGE.join('\n')}` };
  return (await SUBCOMMANDS[name]())[name](argv, ctx);
}
