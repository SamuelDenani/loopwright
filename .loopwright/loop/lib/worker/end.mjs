/** `loop worker end <dispatch> --rfc <N>`: a worker that is gone without an answer, ended in the ledger with its work kept. The leader runs it, from wherever it stands: it works on the worktree that the worker was opened in. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { shown as idOf } from '../ledger/ids.mjs';
import { dispatchOf, isOpen } from '../ledger/keys.mjs';
import { git } from '../ledger/git.mjs';
import { place } from '../ledger/place.mjs';
import { record } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { shown, why } from './check.mjs';
import { leftoverProblem, newestPatch, saveLeftover } from './leftover.mjs';
import { othersIn } from './live.mjs';
import { takeSettingsOut } from './open-files.mjs';
import { isAnswered, sessions, stateOf } from './sessions.mjs';
import { nextStep } from './state.mjs';
import { eventOf, lookup, problemOf } from './target.mjs';
import { END_USAGE } from './usage.mjs';
import { withWorkerLock } from './worker-lock.mjs';

const problem = problemOf('worker-end');
const TIMEOUT_MS = 20_000;
// A worker that is gone is ended as it is. One that may still run is killed first, and ended only when agentop confirms it. Silent after one ask counts as that.
const KILL_FIRST = new Set(['lost', 'silent']);

// With the word of the person that it stopped, Agentistics is not asked: a list that was not read says `unknown` unless an answer is there.
const NOT_READ = { read: false, rows: [] };

/** The state that lets a worker be ended, or the sentence that says why not. `stopped`: what the person said, for a worker that Agentistics cannot be asked about. */
function endable(state, id, worker, ctx, { rfc, stopped }) {
  const now = stateOf(state, id, stopped === undefined ? sessions(ctx) : NOT_READ, ctx.now.getTime());
  const asked = worker.state === 'asked';
  if (now === 'ended' || now === 'lost' || (now === 'silent' && asked) || (now === 'unknown' && stopped !== undefined)) return { now };
  const ids = { dispatch: id, rfc, session: shown(worker.session), asked, root: ctx.root, cwd: worker.cwd };
  const person = now === 'unknown' ? ' If the person says it stopped, run this again with --stopped "what they said".' : '';
  return { why: `${id} is ${now}, and only a worker that is ended, lost, or silent after it was asked is ended here: ${nextStep(now, ids)}${person}` };
}

/** Why the worktree is not the one to put back, or null: HEAD has to be on a branch of the task. A worktree that is gone has none to check. */
function placeProblem(dispatch, cwd) {
  if (!existsSync(cwd)) return null;
  const branch = git(cwd, ['branch', '--show-current']) ?? '';
  return branch.startsWith(`task/${dispatch.task}-`) ? null : `HEAD of ${cwd} is ${branch ? `on ${branch}` : 'detached'}, not on a branch of ${idOf(dispatch.task)} (task/${dispatch.task}-...): the work is not where it was left. Check out its branch yourself, or tell the person.`;
}

function kill(ctx, session) {
  const result = ctx.exec('agentop', ['session', 'kill', session], { env: ctx.env, cwd: ctx.root, timeout: TIMEOUT_MS });
  return result.error || result.status !== 0 ? why(result) : null;
}

/** `{ why }` for what stops it, or what it takes to end this worker: the ledger as it is, the worker, and the state that lets it be ended. */
function readiness(ctx, found, args) {
  const seen = lookup(found.file, args.id);
  if (seen.why) return seen;
  const chosen = endable(seen.state, args.id, seen.worker, ctx, args);
  return chosen.why ? chosen : { ...seen, ...chosen, why: placeProblem(seen.dispatch, seen.worker.cwd) };
}

function whyOf(now, stopped) {
  if (stopped !== undefined) return `stopped, the person said: ${shown(stopped)}`;
  return now === 'silent' ? 'silent twice' : now;
}
const patchOf = (worker, id) => join(worker.cwd, '.loopwright/run', id, 'left.patch');

/** What would stop the end, found before anything is killed: another live worker in the worktree, or a worktree that cannot be put back. */
function beforeKill(ctx, { state, worker }, id) {
  if (!existsSync(worker.cwd)) return null;
  const others = othersIn(state, id, worker.cwd);
  if (others.length > 0) return `${id} shares ${worker.cwd} with ${others.join(', ')}, which is still open, and putting the worktree back would take its work away: wait for it, then run this again`;
  return leftoverProblem({ cwd: worker.cwd, branch: git(worker.cwd, ['branch', '--show-current']), patch: patchOf(worker, id), env: ctx.env });
}

/** What the worker left, saved, or nothing when its worktree is gone. Throws, having reset nothing, when it cannot be saved. */
function leave(ctx, worker, id) {
  if (!existsSync(worker.cwd)) return { patch: null, gone: true };
  const left = saveLeftover({ cwd: worker.cwd, branch: git(worker.cwd, ['branch', '--show-current']), patch: patchOf(worker, id), env: ctx.env });
  return { ...left, patch: left.patch ?? newestPatch(join(worker.cwd, '.loopwright/run', id)) };
}

const kept = (left) => (left.patch ? `what it had not committed is in ${left.patch}` : 'nothing was left uncommitted');
const said = (id, left) => (left.gone ? `${id} ended: its worktree was gone, so nothing could be saved, and what it had not committed is lost. The next dispatch of its work is told so.` : `${id} ended: ${kept(left)}, and the worktree is clean at ${left.head}. The next dispatch of its work is told of both.`);

/** The end itself, once the session is gone: look again for an answer, save what is left, and record it only if the dispatch is still open. */
async function finish(ctx, found, ready, args) {
  const { state, worker, dispatch, now } = ready;
  if (isAnswered(worker.cwd, dispatch)) {
    return problem(`${args.id} has an answer now, handed in while its session was being killed, so nothing was reset and it is not ended: ${nextStep('answered', { dispatch: args.id, rfc: args.rfc, root: ctx.root, cwd: worker.cwd })}`);
  }
  let left;
  try {
    left = leave(ctx, worker, args.id);
  } catch (error) {
    return problem(error.message);
  }
  if (!left.gone && othersIn(state, args.id, worker.cwd).length === 0) takeSettingsOut(worker.cwd);
  const event = eventOf(ctx, args.id, worker, 'ended', { why: whyOf(now, args.stopped), ...(left.head ? { head: left.head } : {}), ...(left.patch ? { patch: left.patch } : {}) });
  const result = await record(found.file, (current) => (isOpen(dispatchOf(current, args.id) ?? { returned: true })
    ? { event }
    : { problems: [{ rule: 'worker-end', what: `${args.id} is not open any more (it came back or was replaced while it was being ended), so no line was written. Its session is gone, ${kept(left)}, and the worktree is clean.` }] }));
  return result.problems ? refused(result.problems) : { code: 0, out: said(args.id, left) };
}

async function locked(ctx, found, args) {
  const ready = readiness(ctx, found, args);
  if (ready.why) return problem(ready.why);
  const stops = beforeKill(ctx, ready, args.id);
  if (stops) return problem(stops);
  const unconfirmed = KILL_FIRST.has(ready.now) ? kill(ctx, ready.worker.session) : null;
  if (unconfirmed) return problem(`agentop did not confirm that session ${shown(ready.worker.session)} is gone (${unconfirmed}), so nothing was changed: stop it at its window, then run this again`);
  return finish(ctx, found, ready, args);
}

export async function end(argv, ctx) {
  const parsed = parseWorker(argv, { stopped: { type: 'string' } });
  const stopped = parsed?.values.stopped;
  if (!parsed?.id || (stopped !== undefined && stopped.trim() === '')) return { code: 2, out: END_USAGE };
  const args = { id: parsed.id, rfc: parsed.rfc, stopped };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  return withWorkerLock(found.file, () => locked(ctx, found, args));
}
