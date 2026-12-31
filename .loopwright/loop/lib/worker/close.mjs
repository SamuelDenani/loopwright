/** `loop worker close <dispatch> --rfc <N>`: after `ledger return`, the settings file taken out and the session retired. The run folder stays: it goes with the worktree. */
import { dispatchOf, notDone } from '../ledger/keys.mjs';
import { place } from '../ledger/place.mjs';
import { readLedger, record } from '../ledger/record.mjs';
import { withLock } from '../lock.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { shown, why } from './check.mjs';
import { othersIn } from './live.mjs';
import { takeSettingsOut } from './open-files.mjs';
import { sessions } from './sessions.mjs';
import { eventOf, problemOf } from './target.mjs';
import { CLOSE_USAGE } from './usage.mjs';

const problem = problemOf('worker-close');
const TIMEOUT_MS = 20_000;

/** A session that the list was read without, or that is closed there, is retired already. */
function isGone(ctx, session) {
  const list = sessions(ctx);
  const row = list.rows.find((one) => String(one.id) === session);
  return list.read && (!row || row.status === 'closed');
}

function retire(ctx, session) {
  const result = ctx.exec('agentop', ['session', 'retire', session, '--json'], { env: ctx.env, cwd: ctx.root, timeout: TIMEOUT_MS });
  return result.error || result.status !== 0 ? why(result) : null;
}

/** Why the dispatch cannot be closed, or null. */
function notClosable(id, dispatch, worker) {
  if (!dispatch) return `there is no dispatch ${id} on this ledger`;
  if (dispatch.returned === null) return `${id} has no answer on the ledger yet (${notDone(dispatch)}): record it with loop ledger return first, and then close it`;
  return ['opened', 'asked'].includes(worker?.state) ? null : `${id} has no session that is open: ${worker ? `it is ${worker.state}` : 'loop worker open did not open it'}`;
}

async function locked(ctx, found, args) {
  const { state } = readLedger(found.file);
  const dispatch = dispatchOf(state, args.id);
  const worker = Object.hasOwn(state.workers, args.id) ? state.workers[args.id] : undefined;
  if (worker?.state === 'closed') return { code: 0, out: `${args.id} is closed already.` };
  const why = notClosable(args.id, dispatch, worker);
  if (why) return problem(why);
  if (othersIn(state, args.id, worker.cwd).length === 0) takeSettingsOut(worker.cwd);
  const unretired = isGone(ctx, worker.session) ? null : retire(ctx, worker.session);
  if (unretired) return problem(`agentop did not retire session ${shown(worker.session)} (${unretired}). The settings file is gone all the same: run this again when agentop answers`);
  const result = await record(found.file, () => ({ event: eventOf(ctx, args.id, worker, 'closed') }));
  if (result.problems) return refused(result.problems);
  return { code: 0, out: `${args.id} closed: session ${shown(worker.session)} retired, and the settings file is gone. The run folder stays until the worktree goes.` };
}

export async function close(argv, ctx) {
  const args = parseWorker(argv);
  if (!args?.id) return { code: 2, out: CLOSE_USAGE };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  return withLock(`${found.file}.${args.id}.close.lock`, () => locked(ctx, found, args));
}
