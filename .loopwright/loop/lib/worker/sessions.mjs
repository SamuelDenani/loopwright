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

/** One entry for each worker that was opened and has not come back, ended or been closed: `{ dispatch, state, session, next }`. */
export function lookAt(state, { rfc, root }, list, now) {
  return Object.entries(state.workers)
    .filter(([id, worker]) => ['opened', 'asked'].includes(worker.state) && dispatchOf(state, id) && isOpen(dispatchOf(state, id)))
    .map(([id, worker]) => {
      const found = stateOf(state, id, list, now);
      const session = shown(worker.session ?? '');
      return { dispatch: id, state: found, session, next: nextStep(found, { dispatch: id, rfc, session, root, cwd: worker.cwd, asked: worker.state === 'asked' }) };
    });
}

export const lineOf = ({ dispatch, state, session, next }) => `${dispatch} ${state}, session ${session}: ${next}`;
