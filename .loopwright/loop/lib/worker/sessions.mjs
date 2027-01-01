/** What Agentistics lists, and what the ledger and the files say of each worker that is open, crossed into one state. Reads; changes nothing. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readReturn } from '../ledger/answer.mjs';
import { dispatchOf, isOpen } from '../ledger/keys.mjs';
import { failed, parseJson, shown } from './check.mjs';
import { nextStep, workerState } from './state.mjs';

const TIMEOUT_MS = 20_000;

/** `{ read, rows }`: the list of sessions of Agentistics, and whether it could be read at all. */
export function sessions({ exec, env, root }) {
  const result = exec('agentop', ['session', 'list', '--json'], { env, cwd: root, timeout: TIMEOUT_MS });
  const list = failed(result) ? undefined : parseJson(result.stdout);
  const read = Array.isArray(list?.sessions) && !list.unavailable;
  return { read, rows: read ? list.sessions : [] };
}

export const answerPath = (cwd, id) => join(cwd, '.loopwright/run', id, 'answer.md');

/** A valid answer is in the run folder of the worker: the same check that `worker return` made, since a file can be put there by hand. */
export function isAnswered(cwd, dispatch) {
  try {
    return readReturn(readFileSync(answerPath(cwd, dispatch.id), 'utf8'), dispatch.role, dispatch.id).problems.length === 0;
  } catch {
    return false;
  }
}

/** The state of worker `id` of `state`, from the list as it was read and `now` in ms. */
export const stateOf = (state, id, list, now) => {
  const worker = state.workers[id];
  const row = list.rows.find((one) => String(one.id) === worker.session);
  const asked = worker.state === 'asked' ? worker.at : null;
  return workerState({ answered: isAnswered(worker.cwd, dispatchOf(state, id)), row, listRead: list.read, openedAt: worker.at, askedAt: asked, now });
};

/** The row of a worker whose dispatch is out and was started: `{ dispatch, state, session, next }`. */
function liveRow(state, id, worker, { rfc, root }, list, now) {
  const found = stateOf(state, id, list, now);
  const session = shown(worker.session ?? '');
  return { dispatch: id, state: found, session, next: nextStep(found, { dispatch: id, rfc, session, root, cwd: worker.cwd, asked: worker.state === 'asked' }) };
}

/** The row of a worker that no wait can change: one not confirmed as started, one that waits for room, or one that came back and was not closed. */
function standingRow(id, worker, { rfc, root }, found) {
  const session = worker.session === undefined ? undefined : shown(worker.session);
  return { dispatch: id, state: found, ...(session === undefined ? {} : { session }), next: nextStep(found, { dispatch: id, rfc, session, root, cwd: worker.cwd }) };
}

/** One entry for each worker that the ledger has and that is not done: the ones opened and not back (`working`, `silent`...), and the ones that `STANDING` names. */
export function lookAt(state, where, list, now) {
  return Object.entries(state.workers).flatMap(([id, worker]) => {
    const dispatch = dispatchOf(state, id);
    const started = ['opened', 'asked'].includes(worker.state);
    if (!dispatch) return [];
    if (dispatch.returned !== null) return started ? [standingRow(id, worker, where, 'returned')] : [];
    if (!isOpen(dispatch)) return [];
    if (started) return [liveRow(state, id, worker, where, list, now)];
    return ['opening', 'waiting'].includes(worker.state) ? [standingRow(id, worker, where, worker.state)] : [];
  });
}

export const lineOf = ({ dispatch, state, session, next }) => `${dispatch} ${state}${session === undefined ? '' : `, session ${session}`}: ${next}`;
