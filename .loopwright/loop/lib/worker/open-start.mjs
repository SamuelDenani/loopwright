/** Starting the session with `agentop`, and finding one that an earlier call started. What agentop printed is data from outside. */
import { realpathSync } from 'node:fs';
import { shown as idOf } from '../ledger/ids.mjs';
import { workOf } from '../ledger/keys.mjs';
import { AGENTOP_TIMEOUT_MS } from './worker-lock.mjs';
import { failed, parseJson, shown, why } from './check.mjs';

const ID = /^[\w.:-]{1,80}$/;
const NO_ROOM = new Set(['memory_budget', 'top-tier-cap']);

// `Vera · coder · #61 step 2 · d14`: the dispatch comes last, because recovery reads it there.
export const nameOf = (dispatch) => [dispatch.persona?.name, dispatch.role, `${idOf(dispatch.task)} ${dispatch.step ? `step ${dispatch.step.n}` : workOf(dispatch)}`, dispatch.id].filter(Boolean).join(' · ');

/** Never --force, --shared-cwd, --mode or --wait. The ids go as the board's references only when both are the board's. */
export function sessionArgs({ cwd, dispatch, rfc }) {
  const board = typeof rfc === 'string' && typeof dispatch.task === 'string' ? ['--task', rfc, '--subtask', dispatch.task] : [];
  return ['session', 'claude', '--bg', '--json', '--role', 'worker', '--cwd', cwd, '--name', nameOf(dispatch), '--model', dispatch.model, ...board, '-p', `Read .loopwright/run/${dispatch.id}/prompt.md and carry it out.`];
}

const refusalOf = (found) => (found !== null && typeof found === 'object' ? (found.message ?? found.detail ?? found.refusal ?? found.code) : undefined);

/** `{ id, ready }` for a session that started, `{ waiting }` for no room now, `{ failed }` for a refusal, `{ unclear }` when it may have started. */
export function started({ exec, env, root }, args) {
  const result = exec('agentop', args, { env, cwd: root, timeout: AGENTOP_TIMEOUT_MS });
  const found = parseJson(result.stdout);
  // An id that agentop gives is part of what we write and say: one that is not plain is an answer that cannot be read.
  if (typeof found?.id === 'string') return ID.test(found.id) ? { id: found.id, ready: found.configuration?.ready !== false } : { unclear: 'the session id is not one that agentop gives' };
  const message = result.error ? undefined : refusalOf(found);
  if (message === undefined) return { unclear: why(result) };
  return NO_ROOM.has(found.code) ? { waiting: shown(message) } : { failed: shown(message) };
}

const sameFolder = (a, b) => {
  try {
    return realpathSync(a) === b;
  } catch {
    return a === b;
  }
};

/** The id of the session that an earlier call started for this dispatch in this folder, `{ none: true }`, or `{ problem }` when the list cannot be read. */
export function sessionOf({ exec, env, root }, { id, cwd }) {
  const result = exec('agentop', ['session', 'list', '--json'], { env, cwd: root, timeout: AGENTOP_TIMEOUT_MS });
  const list = failed(result) ? undefined : parseJson(result.stdout);
  if (!Array.isArray(list?.sessions) || list.unavailable) return { problem: failed(result) ? why(result) : shown(list?.unavailable ?? 'not a list of sessions') };
  const row = list.sessions.find((one) => typeof one.label === 'string' && one.label.endsWith(` · ${id}`) && typeof one.cwd === 'string' && sameFolder(one.cwd, cwd));
  if (!row) return { none: true };
  return ID.test(String(row.id)) ? { id: String(row.id) } : { problem: 'the session id is not one that agentop gives' };
}
