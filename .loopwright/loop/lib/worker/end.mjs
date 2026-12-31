/** `loop worker end <dispatch> --rfc <N>`: a worker that is gone without an answer, ended in the ledger with its work kept. The leader runs it, from wherever it stands: it works on the worktree that the worker was opened in. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { shown as idOf } from '../ledger/ids.mjs';
import { git } from '../ledger/git.mjs';
import { withLock } from '../lock.mjs';
import { place } from '../ledger/place.mjs';
import { record } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { parseWorker } from './args.mjs';
import { shown, why } from './check.mjs';
import { saveLeftover } from './leftover.mjs';
import { othersIn } from './live.mjs';
import { takeSettingsOut } from './open-files.mjs';
import { sessions, stateOf } from './sessions.mjs';
import { nextStep } from './state.mjs';
import { eventOf, lookup, problemOf } from './target.mjs';
import { END_USAGE } from './usage.mjs';

const problem = problemOf('worker-end');
const TIMEOUT_MS = 20_000;
// A worker that is gone is ended as it is. One that may still run is killed first, and ended only when agentop confirms it. Silent after one ask counts as that.
const KILL_FIRST = new Set(['lost', 'silent']);

/** The state that lets a worker be ended, or the sentence that says why not. */
function endable(state, id, worker, ctx, rfc) {
  const now = stateOf(state, id, sessions(ctx), ctx.now.getTime());
  const asked = worker.state === 'asked';
  if (now === 'ended' || now === 'lost' || (now === 'silent' && asked)) return { now };
  const ids = { dispatch: id, rfc, session: shown(worker.session), asked };
  return { why: `${id} is ${now}, and only a worker that is ended, lost, or silent after it was asked is ended here: ${nextStep(now, ids)}` };
}

/** Why the worktree is not the one to put back, or null: HEAD has to be on a branch of the task. */
function placeProblem(dispatch, cwd) {
  if (!existsSync(cwd)) return `the worktree ${cwd} is gone, so there is nothing to put back: ask the person`;
  const branch = git(cwd, ['branch', '--show-current']) ?? '';
  return branch.startsWith(`task/${dispatch.task}-`) ? null : `HEAD of ${cwd} is ${branch ? `on ${branch}` : 'detached'}, not on a branch of ${idOf(dispatch.task)} (task/${dispatch.task}-...): the work is not where it was left. Check out its branch yourself, or tell the person.`;
}

function kill(ctx, session) {
  const result = ctx.exec('agentop', ['session', 'kill', session], { env: ctx.env, cwd: ctx.root, timeout: TIMEOUT_MS });
  return result.error || result.status !== 0 ? why(result) : null;
}

async function locked(ctx, found, args) {
  const seen = lookup(found.file, args.id);
  if (seen.why) return problem(seen.why);
  const { state, dispatch, worker } = seen;
  const chosen = endable(state, args.id, worker, ctx, args.rfc);
  if (chosen.why) return problem(chosen.why);
  const where = placeProblem(dispatch, worker.cwd);
  if (where) return problem(where);
  const unconfirmed = KILL_FIRST.has(chosen.now) ? kill(ctx, worker.session) : null;
  if (unconfirmed) return problem(`agentop did not confirm that session ${shown(worker.session)} is gone (${unconfirmed}), so nothing was changed: stop it at its window, then run this again`);
  let left;
  try {
    left = saveLeftover({ cwd: worker.cwd, branch: git(worker.cwd, ['branch', '--show-current']), patch: join(worker.cwd, '.loopwright/run', args.id, 'left.patch'), env: ctx.env });
  } catch (error) {
    return problem(error.message);
  }
  if (othersIn(state, args.id, worker.cwd).length === 0) takeSettingsOut(worker.cwd);
  const reason = chosen.now === 'silent' ? 'silent twice' : chosen.now;
  const event = eventOf(ctx, args.id, worker, 'ended', { why: reason, head: left.head, ...(left.patch ? { patch: left.patch } : {}) });
  const result = await record(found.file, () => ({ event }));
  if (result.problems) return refused(result.problems);
  const kept = left.patch ? `what it had not committed is in ${left.patch}` : 'nothing was left uncommitted';
  return { code: 0, out: `${args.id} ended: ${kept}, and the worktree is clean at ${left.head}. The next dispatch of its work is told of both, which a second ended on the same work needs a ruling by the author to follow.` };
}

export async function end(argv, ctx) {
  const args = parseWorker(argv);
  if (!args?.id) return { code: 2, out: END_USAGE };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  return withLock(`${found.file}.${args.id}.end.lock`, () => locked(ctx, found, args));
}
