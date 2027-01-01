/** `loop worker <subcommand>`: the specialists as sessions of Agentistics. Each subcommand is a file under lib/worker/. */
import { ASK_USAGE, CHECK_USAGE, CLOSE_USAGE, END_USAGE, GUARD_USAGE, OPEN_USAGE, RETURN_USAGE, STATUS_USAGE, WAIT_USAGE } from '../lib/worker/usage.mjs';

export const summary = 'Worker mode: open the specialists as Agentistics sessions; a worker hands its answer in with return; the leader looks (status also lists a worker not confirmed as started, one that waits for room, and one that came back and is not closed), waits, asks, ends a dead one and closes. Guards what a worker may run.';

// Loaded when asked for: the guard runs on every call of a worker, and must start on a clone where no package is installed.
const SUBCOMMANDS = {
  check: () => import('../lib/worker/check.mjs'),
  open: () => import('../lib/worker/open.mjs'),
  guard: () => import('../lib/worker/guard.mjs'),
  return: () => import('../lib/worker/return.mjs'),
  status: () => import('../lib/worker/status.mjs'),
  wait: () => import('../lib/worker/wait.mjs'),
  ask: () => import('../lib/worker/ask.mjs'),
  end: () => import('../lib/worker/end.mjs'),
  close: () => import('../lib/worker/close.mjs'),
};
const USAGE = [CHECK_USAGE, OPEN_USAGE, RETURN_USAGE, STATUS_USAGE, WAIT_USAGE, ASK_USAGE, END_USAGE, CLOSE_USAGE, GUARD_USAGE];

export async function run([name, ...argv], ctx) {
  if (!Object.hasOwn(SUBCOMMANDS, name ?? '')) return { code: 2, out: `loop worker: ${name === undefined ? 'needs a subcommand' : `no subcommand "${name}"`}.\n${USAGE.join('\n')}` };
  return (await SUBCOMMANDS[name]())[name](argv, ctx);
}
