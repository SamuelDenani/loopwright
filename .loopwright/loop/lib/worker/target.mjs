/** What `ask` and `end` start from: the worker of a dispatch that is out, as the ledger has it. */
import { dispatchOf, isOpen, notDone } from '../ledger/keys.mjs';
import { readLedger } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { LIVE } from './live.mjs';

export const problemOf = (rule) => (what) => refused([{ rule, what }]);

/** `{ state, dispatch, worker }`, or `{ why }` when the dispatch is not out or was not opened as a session. */
export function lookup(file, id) {
  const { state } = readLedger(file);
  const dispatch = dispatchOf(state, id);
  const worker = Object.hasOwn(state.workers, id) ? state.workers[id] : undefined;
  if (!dispatch) return { why: `there is no dispatch ${id} on this ledger` };
  if (!isOpen(dispatch)) return { why: `${id} is not open: ${notDone(dispatch) ?? 'it came back done'}` };
  if (!LIVE.includes(worker?.state) || worker.state === 'opening') return { why: `${id} has no session that was opened and is out: ${worker ? `it is ${worker.state}` : 'loop worker open did not open it'}` };
  return { state, dispatch, worker };
}

/** The event of `loop worker`: the worker it is about is `worker`, and what it says is `more`. */
export const eventOf = (ctx, id, worker, now, more = {}) => ({ type: 'worker', at: ctx.now.toISOString(), dispatch: id, state: now, cwd: worker.cwd, session: worker.session, ...more });
